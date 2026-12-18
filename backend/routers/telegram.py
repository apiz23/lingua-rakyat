"""
routers/telegram.py — Telegram Bot via Webhook (works on Vercel serverless)
============================================================================
Setup (one-time):
  1. Add BOT_TOKEN to backend env vars
  2. Deploy backend
  3. Webhook setup is disabled pending operator authorization and a canonical URL
Commands:
  /start  — welcome
  /docs   — list documents
  /clear  — reset session
"""

import asyncio
import hashlib
import hmac
import logging
import os
import uuid
from collections import OrderedDict

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

from routers.documents import load_documents
from utils.rag_pipeline import answer_question
from utils.voice_helpers import transcribe_audio

logger = logging.getLogger("telegram_router")
router = APIRouter()
machine_v1_router = APIRouter()

BOT_TOKEN = os.getenv("BOT_TOKEN", "")

try:
    MAX_AUDIO_BYTES = max(1, int(os.getenv("TELEGRAM_MAX_AUDIO_BYTES", str(10 * 1024 * 1024))))
except ValueError:
    MAX_AUDIO_BYTES = 10 * 1024 * 1024

try:
    UPDATE_DEDUPE_LIMIT = max(1, int(os.getenv("TELEGRAM_UPDATE_DEDUPE_LIMIT", "1024")))
except ValueError:
    UPDATE_DEDUPE_LIMIT = 1024

_seen_update_ids: "OrderedDict[tuple[object, str, int], None]" = OrderedDict()


def _is_duplicate_update(path: str, update_id: int, scope: object = None) -> bool:
    key = (scope, path, update_id)
    if key in _seen_update_ids:
        _seen_update_ids.move_to_end(key)
        return True
    _seen_update_ids[key] = None
    while len(_seen_update_ids) > UPDATE_DEDUPE_LIMIT:
        _seen_update_ids.popitem(last=False)
    return False

# Deterministic webhook secret derived from the bot token so Telegram can
# authenticate that incoming updates came from Telegram, not an attacker.
# The same secret is passed to Telegram's setWebhook() at setup time and
# verified on every incoming webhook request via the X-Telegram-Bot-Api-Secret-Token header.
_TELEGRAM_WEBHOOK_SECRET: str = ""


def _get_webhook_secret() -> str:
    global _TELEGRAM_WEBHOOK_SECRET
    if not _TELEGRAM_WEBHOOK_SECRET and BOT_TOKEN:
        _TELEGRAM_WEBHOOK_SECRET = hashlib.sha256(BOT_TOKEN.encode()).hexdigest()[:32]
    return _TELEGRAM_WEBHOOK_SECRET


def _bot():
    from telegram import Bot
    return Bot(token=BOT_TOKEN)


def _supabase():
    from utils.auth import get_supabase
    return get_supabase(admin=True)




def _get_session(chat_id: str) -> dict:
    try:
        result = _supabase().table("lr_tg_sessions").select("*").eq("chat_id", chat_id).execute()
        if result.data:
            row = result.data[0]
            return {
                "document_id": row.get("document_id"),
                "doc_name": row.get("doc_name", ""),
                "session_id": row.get("session_id") or str(uuid.uuid4()),
                "user_id": f"tg_{chat_id}",
                "history": row.get("history") or [],
                "doc_map": row.get("doc_map") or {},
            }
    except Exception as exc:
        logger.warning("Session fetch failed: %s", exc)
    return {
        "document_id": None,
        "doc_name": "",
        "session_id": str(uuid.uuid4()),
        "user_id": f"tg_{chat_id}",
        "history": [],
        "doc_map": {},
    }


def _save_session(chat_id: str, session: dict) -> None:
    try:
        _supabase().table("lr_tg_sessions").upsert({
            "chat_id": chat_id,
            "document_id": session.get("document_id"),
            "doc_name": session.get("doc_name", ""),
            "session_id": session.get("session_id", ""),
            "history": session.get("history", [])[-6:],
            "doc_map": session.get("doc_map", {}),
        }).execute()
    except Exception as exc:
        logger.warning("Session save failed: %s", exc)




def _get_docs() -> list:
    try:


        return load_documents()
    except Exception as exc:
        logger.error("Failed to fetch docs: %s", exc)
        return []


def _format_answer(result: dict) -> str:
    answer = result.get("answer", "No answer returned.")
    sources = result.get("sources", [])
    lang = result.get("language", "en")

    source_label = {"ms": "📄 Sumber", "zh-cn": "📄 来源"}.get(lang, "📄 Sources")
    confidence_emoji = {"high": "🟢", "medium": "🟡", "low": "🔴"}.get(
        result.get("confidence_label", ""), ""
    )

    source_line = ""
    if sources:
        top = sources[0]
        source_line = (
            f"\n\n{source_label}: {top.get('doc_name', 'Document')}, "
            f"pg {top.get('page_start', '?')} (score: {top.get('score', 0):.2f})"
        )

    note = ""
    if result.get("evidence_mode") in ("cautious", "insufficient"):
        sentence = result.get("confidence_explanation")
        if sentence:
            note = f"\n⚠ {sentence}"

    return f"{answer}{source_line}\n{confidence_emoji}{note}".strip()




async def _handle_message(bot, update) -> None:
    message = update.message
    if not message:
        return

    chat_id = str(message.chat_id)
    session = await asyncio.to_thread(_get_session, chat_id)
    text = (message.text or "").strip()


    if text == "/start":
        await bot.send_message(
            chat_id=chat_id,
            text=(
                "👋 *Lingua Rakyat*\n\n"
                "Send me a Malaysian government PDF and I'll answer your questions "
                "in Malay, English, or Chinese.\n\n"
                "📎 Send a PDF or use /docs to pick an existing document."
            ),
            parse_mode="Markdown",
        )
        return


    if text == "/clear":
        session["document_id"] = None
        session["doc_name"] = ""
        session["history"] = []
        await asyncio.to_thread(_save_session, chat_id, session)
        await bot.send_message(chat_id=chat_id, text="🗑️ Cleared. Send a PDF or /docs to select one.")
        return


    if text == "/docs":
        docs = await asyncio.to_thread(_get_docs)
        if not docs:
            await bot.send_message(chat_id=chat_id, text="No documents uploaded yet.")
            return

        doc_map = {doc["id"]: doc["name"] for doc in docs[:10]}
        session["doc_map"] = doc_map
        await asyncio.to_thread(_save_session, chat_id, session)

        from telegram import InlineKeyboardButton, InlineKeyboardMarkup
        keyboard = [
            [InlineKeyboardButton(doc["name"][:40], callback_data=f"sel:{doc['id'][:50]}")]
            for doc in docs[:10]
        ]
        await bot.send_message(
            chat_id=chat_id,
            text="Select a document:",
            reply_markup=InlineKeyboardMarkup(keyboard),
        )
        return


    if message.document and message.document.file_name.lower().endswith(".pdf"):
        # Fail closed. Public chat uploads bypass the ingestion, source and
        # publication review pipeline, so they are not accepted here. Operators
        # upload through the authorized admin API instead.
        await bot.send_message(
            chat_id=chat_id,
            text=(
                "🔒 Direct PDF uploads are disabled. "
                "Use /docs to choose an official verified document."
            ),
        )
        return


    if message.voice:
        await bot.send_message(chat_id=chat_id, text="🎤 Transcribing...")
        try:
            declared_size = getattr(message.voice, "file_size", None)
            if (
                isinstance(declared_size, int)
                and not isinstance(declared_size, bool)
                and declared_size > MAX_AUDIO_BYTES
            ):
                await bot.send_message(chat_id=chat_id, text="❌ Voice message is too large.")
                return
            tg_file = await bot.get_file(message.voice.file_id)
            audio_bytes = bytes(await tg_file.download_as_bytearray())
            if len(audio_bytes) > MAX_AUDIO_BYTES:
                await bot.send_message(chat_id=chat_id, text="❌ Voice message is too large.")
                return
            result = await asyncio.to_thread(transcribe_audio, audio_bytes, "voice.ogg")
            text = result.get("transcript", "").strip()
            if not text:
                await bot.send_message(chat_id=chat_id, text="Could not transcribe. Try again.")
                return
            await bot.send_message(chat_id=chat_id, text=f"🎤 *Heard:* {text}", parse_mode="Markdown")
        except Exception as exc:
            logger.error("Transcription failed: %s", type(exc).__name__)
            await bot.send_message(chat_id=chat_id, text="❌ Transcription failed. Please try again.")
            return


    if not text:
        return

    if not session["document_id"]:
        await bot.send_message(chat_id=chat_id, text="Send a PDF first, or /docs to select a document.")
        return

    await bot.send_chat_action(chat_id=chat_id, action="typing")

    try:
        from routers.chat import AskRequest, _authorize_ask_documents

        document_id = session["document_id"]
        request_body = AskRequest(
            user_id=session["user_id"],
            document_id=document_id,
            document_name=session["doc_name"],
            session_id=session["session_id"],
            question=text,
        )
        namespaces, allowed_revisions = await asyncio.to_thread(
            _authorize_ask_documents, None, request_body
        )
        result = await asyncio.to_thread(
            answer_question,
            question=text,
            document_id=document_id,
            chat_history=session["history"][-6:] or None,
            namespaces=namespaces,
            allowed_revisions=allowed_revisions,
        )
    except HTTPException:
        session["document_id"] = None
        session["doc_name"] = ""
        session["history"] = []
        await asyncio.to_thread(_save_session, chat_id, session)
        await bot.send_message(
            chat_id=chat_id,
            text="🔒 That document is no longer public. Use /docs to pick an available one.",
        )
        return
    except Exception as exc:
        logger.error("Q&A failed: %s", type(exc).__name__)
        await bot.send_message(chat_id=chat_id, text="❌ Error processing your question. Please try again.")
        return

    session["history"].append({"question": text, "answer": result.get("answer", "")})
    await asyncio.to_thread(_save_session, chat_id, session)

    await bot.send_message(chat_id=chat_id, text=_format_answer(result))


async def _handle_callback(bot, update) -> None:
    query = update.callback_query
    if not query:
        return

    await bot.answer_callback_query(callback_query_id=query.id)
    chat_id = str(query.message.chat_id)
    session = await asyncio.to_thread(_get_session, chat_id)

    if query.data.startswith("sel:"):
        doc_id = query.data.split(":", 1)[1]
        doc_name = session.get("doc_map", {}).get(doc_id, doc_id)
        session["document_id"] = doc_id
        session["doc_name"] = doc_name
        session["history"] = []
        await asyncio.to_thread(_save_session, chat_id, session)

        await bot.edit_message_text(
            chat_id=chat_id,
            message_id=query.message.message_id,
            text=f"✅ Selected: *{doc_name}*\nNow ask your question.",
            parse_mode="Markdown",
        )




@router.post("/webhook")
async def telegram_webhook(request: Request):
    if not BOT_TOKEN:
        return JSONResponse({"error": "BOT_TOKEN not set"}, status_code=500)

    secret = _get_webhook_secret()
    if secret:
        header_secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
        try:
            secret_ok = bool(header_secret) and hmac.compare_digest(header_secret, secret)
        except TypeError:
            secret_ok = False
        if not secret_ok:
            logger.warning("[Telegram] Webhook called with invalid or missing secret token")
            raise HTTPException(status_code=401, detail="Invalid webhook secret token")

    try:
        from telegram import Update
        data = await request.json()
        if isinstance(data, dict):
            update_id = data.get("update_id")
            if isinstance(update_id, int) and not isinstance(update_id, bool):
                if _is_duplicate_update(request.url.path, update_id, request.app):
                    return JSONResponse({"ok": True})
        bot = _bot()
        update = Update.de_json(data, bot)

        if update.message:
            await _handle_message(bot, update)
        elif update.callback_query:
            await _handle_callback(bot, update)

    except Exception as exc:
        logger.error("Webhook error: %s", type(exc).__name__)

    return JSONResponse({"ok": True})




machine_v1_router.add_api_route(
    "/telegram/webhook",
    telegram_webhook,
    methods=["POST"],
    name="telegram_webhook_v1",
)




@router.get("/setup")
def setup_webhook(request: Request):
    _ = request


    raise HTTPException(
        status_code=503,
        detail="Telegram webhook setup is temporarily unavailable.",
    )
