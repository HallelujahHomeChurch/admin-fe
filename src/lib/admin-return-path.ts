const allowedReturnPaths = [
  /^\/users(?:\?.*)?$/,
  /^\/users\/[0-9a-f-]{36}(?:\?.*)?$/i,
  /^\/memberships(?:\?.*)?$/,
  /^\/memberships\/organization-units\/[0-9a-f-]{36}(?:\?.*)?$/i,
]

export function adminReturnPath(value: string | null, fallback: string) {
  return value && allowedReturnPaths.some((pattern) => pattern.test(value)) ? value : fallback
}
