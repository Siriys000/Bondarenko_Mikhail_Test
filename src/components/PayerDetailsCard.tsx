import { Building2, Check, Copy, Mail, MapPin } from 'lucide-react';
import { useState } from 'react';
import type { PayerInfo } from '../types/order';

interface PayerDetailsCardProps {
  payer: PayerInfo;
  onCopy: (message: string) => void;
}

export function PayerDetailsCard({ payer, onCopy }: PayerDetailsCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyAll = async () => {
    const text = [
      payer.name,
      `ИНН: ${payer.inn}`,
      `КПП: ${payer.kpp}`,
      `Адрес: ${payer.address}`,
      `Email: ${payer.email}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onCopy('Реквизиты скопированы');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onCopy('Не удалось скопировать автоматически');
    }
  };

  return (
    <section
      aria-labelledby="payer-heading"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <h2 id="payer-heading" className="text-sm font-semibold text-slate-900">
              Покупатель и плательщик
            </h2>
            {payer.isFictional && (
              <p className="text-[11px] font-medium text-slate-500">Учебные реквизиты</p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleCopyAll}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          title="Скопировать реквизиты"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              <span className="text-emerald-700">Готово</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Копировать</span>
            </>
          )}
        </button>
      </div>

      <div className="space-y-3 text-sm">
        <div>
          <p className="font-semibold text-slate-900">{payer.name}</p>
        </div>

        <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
          <div>
            <dt className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">ИНН</dt>
            <dd className="mt-0.5 font-mono text-xs font-medium text-slate-800 tabular-nums">
              {payer.inn}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">КПП</dt>
            <dd className="mt-0.5 font-mono text-xs font-medium text-slate-800 tabular-nums">
              {payer.kpp}
            </dd>
          </div>
        </dl>

        <div className="space-y-2 text-xs text-slate-600">
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>{payer.address}</span>
          </div>
          <div className="flex items-center gap-2">
            <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <a href={`mailto:${payer.email}`} className="text-blue-700 hover:underline">
              {payer.email}
            </a>
          </div>
        </div>
      </div>

      {payer.isFictional && (
        <p className="border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-500">
          {payer.note}
        </p>
      )}
    </section>
  );
}
