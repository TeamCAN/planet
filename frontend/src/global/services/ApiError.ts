export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.message === 'string' ? body.message : '설정 요청에 실패했습니다.');
    this.status = status; this.code = typeof body.code === 'string' ? body.code : 'REQUEST_FAILED'; this.body = body;
  }
}
