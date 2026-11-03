from collections.abc import Callable
from dataclasses import dataclass
from typing import get_args

from pydantic import BaseModel

from app.schemas.code_lab import LinkedListEventType, LinkedListRunRequest, QueueEventType, QueueRunRequest, StackEventType, StackRunRequest
from app.services.code_lab import linked_list, queue, stack


@dataclass(frozen=True)
class ModuleSpec:
    id: str
    title: str
    description: str
    request_model: type[BaseModel]
    run: Callable
    event_types: tuple[str, ...]
    op_concepts: dict[str, str]
    max_items: int
    max_events: int

    @property
    def ops(self) -> list[str]:
        return list(self.op_concepts)


MODULES: dict[str, ModuleSpec] = {
    "linked-list": ModuleSpec(
        "linked-list", "Linked List", "Follow head, tail, and next pointers as deterministic operations run.",
        LinkedListRunRequest, linked_list.run_linked_list, get_args(LinkedListEventType),
        {"create": "ll-node-pointer", "insert": "ll-insertion", "delete": "ll-deletion", "traverse": "ll-traversal-complexity", "search": "ll-traversal-complexity", "reverse": "ll-reversal"},
        linked_list.MAX_NODES, linked_list.MAX_EVENTS,
    ),
    "stack": ModuleSpec(
        "stack", "Stack", "Push and pop at the top: the last item in is the first out.",
        StackRunRequest, stack.run_stack, get_args(StackEventType),
        {"push": "stack-operations", "pop": "stack-lifo", "peek": "stack-operations", "is_empty": "stack-operations"},
        stack.MAX_ITEMS, stack.MAX_EVENTS,
    ),
    "queue": ModuleSpec(
        "queue", "Queue", "Enqueue at the rear and dequeue at the front: the first item in is the first out.",
        QueueRunRequest, queue.run_queue, get_args(QueueEventType),
        {"enqueue": "queue-operations", "dequeue": "queue-fifo", "peek": "queue-operations", "is_empty": "queue-operations"},
        queue.MAX_ITEMS, queue.MAX_EVENTS,
    ),
}
