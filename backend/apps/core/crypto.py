import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


def _cipher():
    material = (getattr(settings, 'SYSTEM_CONFIG_ENCRYPTION_KEY', '') or settings.SECRET_KEY).encode('utf-8')
    if not material:
        raise ImproperlyConfigured('Chưa cấu hình khóa mã hóa dữ liệu hệ thống.')
    key = base64.urlsafe_b64encode(hashlib.sha256(material).digest())
    return Fernet(key)


def encrypt_secret(value: str) -> str:
    if not value:
        return ''
    return _cipher().encrypt(value.encode('utf-8')).decode('ascii')


def decrypt_secret(value: str) -> str:
    if not value:
        return ''
    try:
        return _cipher().decrypt(value.encode('ascii')).decode('utf-8')
    except InvalidToken as exc:
        raise ImproperlyConfigured(
            'Không thể giải mã cấu hình hệ thống. Kiểm tra SYSTEM_CONFIG_ENCRYPTION_KEY.'
        ) from exc
