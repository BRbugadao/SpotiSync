export type LyricLine = { time: number; text: string };
export function parseLrc(input: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const line of input.split(/\r?\n/)) {
    const matches = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    const text = line.replace(/\[(?:\d{1,2}:){1}\d{2}(?:[.:]\d{1,3})?\]/g, '').trim();
    for (const m of matches) out.push({ time: Number(m[1])*60 + Number(m[2]) + Number('0.'+(m[3] || '0')), text });
  }
  return out.sort((a,b) => a.time-b.time);
}
export function activeLine(lines: LyricLine[], seconds: number): number {
  let low=0, high=lines.length-1, result=-1;
  while (low<=high) { const mid=(low+high)>>1; if(lines[mid].time<=seconds){result=mid;low=mid+1;}else high=mid-1; }
  return result;
}
