export const card = 'bg-white dark:bg-[#242924] border border-primary/8 dark:border-mint/10 rounded-[20px] shadow-sm overflow-hidden mb-6';
export const head = 'px-6 md:px-8 py-5 border-b border-primary/6 dark:border-mint/8 flex flex-wrap gap-3 justify-between items-center';
export const title = 'font-serif text-lg font-bold text-primary dark:text-[#e8f0e0]';
export const muted = 'text-xs text-[#9ca3af] dark:text-[#6b7d65]';
export const th = 'font-mono text-[10px] text-[#9ca3af] dark:text-[#6b7d65] uppercase tracking-wider text-left px-4 py-3';
export const td = 'px-4 py-3 text-sm text-primary dark:text-[#e8f0e0]';
export const row = 'border-t border-primary/4 dark:border-mint/5';
export const link = 'text-xs font-semibold text-primary-light dark:text-mint hover:text-primary dark:hover:text-cream transition-colors cursor-pointer';
export const danger = 'text-xs font-semibold text-rose-600 cursor-pointer';
export const input = 'py-2 px-3 rounded-xl border border-primary/12 dark:border-mint/12 bg-warm-white dark:bg-[#1a1f1a] text-primary dark:text-cream text-xs focus:outline-none';
export const button = 'bg-primary hover:bg-primary-light text-cream font-bold text-xs px-6 py-2.5 rounded-full cursor-pointer disabled:opacity-60';

export const money = (v: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(v);
export const when = (iso: string) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** A plain date such as 2027-02-01, which has no time zone. */
export const day = (date: string) => new Date(`${date}T00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
