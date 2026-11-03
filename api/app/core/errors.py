"""Domain errors raised by services and mapped to the HTTP error envelope in one place."""


class DomainError(Exception):
    status: int = 400
    code: str = "bad_request"

    def __init__(self, message: str, *, details: object | None = None, headers: dict[str, str] | None = None):
        super().__init__(message)
        self.message = message
        self.details = details
        self.headers = headers


class BadRequest(DomainError):
    status, code = 400, "bad_request"


class Unauthorized(DomainError):
    status, code = 401, "auth_required"


class InvalidCredentials(Unauthorized):
    code = "invalid_credentials"


class NotFound(DomainError):
    status, code = 404, "not_found"


class Conflict(DomainError):
    status, code = 409, "conflict"


class VersionConflict(Conflict):
    code = "version_conflict"


class Duplicate(Conflict):
    code = "duplicate"


class InUse(Conflict):
    code = "in_use"


class StaleJob(Conflict):
    code = "stale_job"


class PayloadTooLarge(DomainError):
    status, code = 413, "payload_too_large"


class UnsupportedMedia(DomainError):
    status, code = 415, "unsupported_media_type"


class SemanticValidation(DomainError):
    status, code = 422, "validation_error"


class PreconditionRequired(DomainError):
    status, code = 428, "precondition_required"


class RateLimited(DomainError):
    status, code = 429, "rate_limited"


class ProviderError(DomainError):
    """A provider call failed. `transient` errors may be retried by the worker."""

    status, code = 502, "provider_error"

    def __init__(self, message: str, *, transient: bool = False):
        super().__init__(message)
        self.transient = transient
