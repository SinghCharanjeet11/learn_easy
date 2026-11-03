from dataclasses import dataclass

from fastapi import Query, Response


@dataclass(frozen=True)
class Page:
    limit: int
    offset: int


def page_params(limit: int = Query(default=50, ge=1, le=200), offset: int = Query(default=0, ge=0)) -> Page:
    return Page(limit=limit, offset=offset)


def set_total(response: Response, total: int) -> None:
    response.headers["X-Total-Count"] = str(total)
