/** Lỗi API đã chuẩn hoá. Backend trả { statusCode, message: string | string[] }. */
export class ApiError extends Error {
  readonly status: number
  readonly messages: string[]

  constructor(status: number, messages: string[]) {
    super(messages[0] ?? `Lỗi ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.messages = messages
  }

  static from(status: number, body: unknown): ApiError {
    const msg = (body as { message?: unknown } | null)?.message
    const messages = Array.isArray(msg)
      ? msg.map(String)
      : typeof msg === 'string'
        ? [msg]
        : [defaultMessage(status)]
    return new ApiError(status, messages)
  }

  static network(): ApiError {
    return new ApiError(0, ['Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.'])
  }
}

export function defaultMessage(status: number): string {
  if (status === 401) return 'Phiên đăng nhập đã hết hạn'
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này'
  if (status === 404) return 'Không tìm thấy dữ liệu'
  if (status === 429) return 'Thao tác quá nhiều lần, thử lại sau ít phút'
  if (status >= 500) return 'Máy chủ gặp lỗi, thử lại sau'
  return `Lỗi ${status}`
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError
}
