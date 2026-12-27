# Serializers and viewsets

Read when: you add or change a serializer, viewset or custom action.

## Fields

- List fields by name. With all fields, a new sensitive column is published on the next deploy.
- Split read and write serializers when the shapes differ.
- Mark server-owned fields read only. Set ownership from the request, never from the body.
- A method field or nested serializer that queries per object makes a query per row. Load the data in the viewset queryset or annotate it.
- Nested writes need your own `create` and `update`, inside a transaction.

## Who sees what

- Scope rows to the user in `get_queryset`. Object-level permission checks are not applied to list results, so the queryset is what hides other users' rows.
- Object-level checks also do not run on create. Check related ids from the body in the serializer or in `perform_create`.
- A custom action that loads objects with its own query skips the object check. Load with `self.get_object()`.
- Give each custom action the permission it needs; do not assume the viewset default fits a destructive one.

## Lists

- Paginate every list, including custom actions that return many rows, and cap the page size a client can ask for.

## Cheap check

On a test environment, log in as a second user and request the first user's list and detail addresses, then try to create a child under the first user's parent. None may succeed.
