import json
import logging
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

logger = logging.getLogger("uvicorn.error")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def send_code(api_key, sender, recipient, code):
    request = Request(
        "https://api.resend.com/emails",
        data=json.dumps({
            "from": sender,
            "to": [recipient],
            "subject": "Hinkali & Vino Control — восстановление пароля",
            "text": (
                "Введите этот код в форме «Забыли пароль?» Hinkali & Vino Control:\n\n"
                f"{code}\n\nКод одноразовый и действует 15 минут. "
                "Если вы не запрашивали восстановление, проигнорируйте это письмо."
            ),
        }).encode(),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with build_opener(NoRedirect()).open(request, timeout=8):
            logger.info("Owner recovery mail accepted by Resend")
    except HTTPError as error:
        logger.warning("Owner recovery mail rejected by Resend (HTTP %d)", error.code)
        error.close()
    except (URLError, OSError):
        logger.warning("Owner recovery mail transport failed")
