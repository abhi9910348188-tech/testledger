export function toOffset({ page = 1, limit = 25 }) {
  return { limit, offset: (page - 1) * limit };
}

export function pageMeta(total, { page = 1, limit = 25 }) {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
