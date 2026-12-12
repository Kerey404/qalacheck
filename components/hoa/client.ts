import { HoaError, type Board, type Command } from '@/lib/hoa/types';

export type Tools = {
  board: Board;
  busy: boolean;
  save: (cmd: Command, file?: File) => Promise<boolean>;
  download: (type: 'act' | 'claim' | 'svg' | 'pdf', id: string, share?: boolean) => Promise<void>;
};
export async function call(court?: string, body?: FormData, document?: URLSearchParams) {
  const headers = new Headers({ 'x-qalacheck': 'hoa' });
  const params = document ?? new URLSearchParams();
  if (court) params.set('court', court);
  const response = await fetch((document ? '/api/hoa/document?' : '/api/hoa?') + params, {
    headers,
    body,
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
  });
  if (!response.ok) throw new HoaError((await response.json()).error.code, response.status);
  return response;
}
export function downloadFile(file: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
