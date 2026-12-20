export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const response = await fetch(path, {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) {
    throw new ApiError(
      data.error || '요청을 처리하는 중 오류가 발생했습니다.',
      response.status
    );
  }
  return data as T;
}

export function previewStudentId(raw: string): string | null {
  const cleaned = raw.trim();
  if (!/^\d{5}$/.test(cleaned)) return null;
  const grade = Number(cleaned.slice(0, 1));
  const classNum = Number(cleaned.slice(1, 3));
  const num = Number(cleaned.slice(3, 5));
  if (grade < 1 || grade > 3 || classNum < 1 || classNum > 20 || num < 1 || num > 50) {
    return null;
  }
  return `${grade}학년 ${classNum}반 ${num}번`;
}

export function computeDday(isoDate: string): { label: string; days: number } {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return { label: 'D-0', days: 0 };
  }
  const [y, m, d] = parts;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(y, m - 1, d);
  const diffDays = Math.round(
    (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays === 0) return { label: 'D-DAY', days: 0 };
  if (diffDays > 0) return { label: `D-${diffDays}`, days: diffDays };
  return { label: `D+${Math.abs(diffDays)}`, days: diffDays };
}

export function formatShortDate(iso: string): string {
  if (!iso) return '';
  const datePart = iso.slice(0, 10);
  return datePart.replaceAll('-', '.');
}

export function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
