"""
Per-IP sliding-window rate limiter and per-instance hourly request cap.
Reads the real client IP behind Cloud Run's single load-balancer hop
(ignoring spoofed leading X-Forwarded-For prefixes) and resets the
instance counter every hour.
"""

from __future__ import annotations

import math
import time
from typing import Callable

from fastapi import Request
from fastapi.responses import JSONResponse

from backend.core.logger import log_function_call, log_warn

ONE_MINUTE_MS = 60 * 1000
ONE_HOUR_MS = 60 * 60 * 1000


def get_client_ip(request: Request) -> str:
    """
    Extracts the real client IP behind 1 trusted proxy hop (Cloud Run GFE).
    Equivalent to Express `app.set('trust proxy', 1)`: takes the rightmost entry
    from X-Forwarded-For (appended by the trusted load balancer) so spoofed
    leading entries cannot bypass per-IP limiting.
    """
    xff = request.headers.get("x-forwarded-for", "").strip()
    if xff:
        parts = [p.strip() for p in xff.split(",") if p.strip()]
        if parts:
            return parts[-1]
    if request.client and request.client.host:
        return request.client.host.strip() or "unknown"
    return "unknown"


class RateLimiter:
    def __init__(
        self,
        *,
        per_ip_max_rpm: int,
        instance_max_requests_per_hour: int,
        now_fn: Callable[[], int] | None = None,
    ) -> None:
        self.per_ip_max_rpm = per_ip_max_rpm
        self.instance_max_requests_per_hour = instance_max_requests_per_hour
        self.now_fn = now_fn or (lambda: int(time.time() * 1000))
        self._ip_timestamps: dict[str, list[int]] = {}
        self._hour_window_start_ms: int = self.now_fn()
        self._instance_count_in_current_hour: int = 0

    def _prune_all_ips(self, cutoff_ms: int) -> None:
        expired_keys: list[str] = []
        for key, timestamps in self._ip_timestamps.items():
            recent = [t for t in timestamps if t > cutoff_ms]
            if not recent:
                expired_keys.append(key)
            else:
                self._ip_timestamps[key] = recent
        for key in expired_keys:
            del self._ip_timestamps[key]

    def check_request(self, request: Request) -> JSONResponse | None:
        """Returns a 429 JSONResponse if rate limited, otherwise None."""
        now = self.now_fn()

        if now - self._hour_window_start_ms >= ONE_HOUR_MS:
            elapsed_hours = (now - self._hour_window_start_ms) // ONE_HOUR_MS
            self._hour_window_start_ms += elapsed_hours * ONE_HOUR_MS
            self._instance_count_in_current_hour = 0
            self._prune_all_ips(now - ONE_MINUTE_MS)
            log_function_call("rateLimiter.hourlyReset", {"hourWindowStartMs": self._hour_window_start_ms})

        if self._instance_count_in_current_hour >= self.instance_max_requests_per_hour:
            retry_after_sec = max(1, math.ceil((self._hour_window_start_ms + ONE_HOUR_MS - now) / 1000))
            log_warn(
                "Instance hourly request cap reached",
                {"cap": self.instance_max_requests_per_hour, "retryAfterSec": retry_after_sec},
            )
            return JSONResponse(
                status_code=429,
                content={
                    "error": "Instance hourly request limit reached. Please try again later.",
                    "errorCode": "rate_limited",
                    "retryable": True,
                },
                headers={"Retry-After": str(retry_after_sec)},
            )

        client_ip = get_client_ip(request)
        minute_cutoff = now - ONE_MINUTE_MS
        prev = self._ip_timestamps.get(client_ip, [])
        recent = [t for t in prev if t > minute_cutoff]

        if len(recent) >= self.per_ip_max_rpm:
            oldest = recent[0] if recent else now
            retry_after_sec = max(1, math.ceil((oldest + ONE_MINUTE_MS - now) / 1000))
            log_warn(
                "Per-IP rate limit exceeded",
                {"perIpMaxRpm": self.per_ip_max_rpm, "retryAfterSec": retry_after_sec},
            )
            return JSONResponse(
                status_code=429,
                content={
                    "error": "Too many requests. Please wait a moment and try again.",
                    "errorCode": "rate_limited",
                    "retryable": True,
                },
                headers={"Retry-After": str(retry_after_sec)},
            )

        recent.append(now)
        self._ip_timestamps[client_ip] = recent
        self._instance_count_in_current_hour += 1

        if len(self._ip_timestamps) > 500:
            self._prune_all_ips(minute_cutoff)

        return None

    def get_stats(self) -> dict[str, int]:
        return {
            "instanceCountInCurrentHour": self._instance_count_in_current_hour,
            "trackedIpCount": len(self._ip_timestamps),
            "hourWindowStartMs": self._hour_window_start_ms,
        }
