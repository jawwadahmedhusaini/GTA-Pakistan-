import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Package,
  ShoppingBag,
  Store,
  Wallet,
  X,
} from 'lucide-react';
import type { EmpressMarketStallRig } from '../buildings/heritage/EmpressMarketStallsBuilder';
import {
  buildSatchelKey,
  formatPkr,
  getSatchelItemCount,
  getSatchelTotalValue,
  type MarketShopState,
  type PurchaseResult,
} from '../interaction/marketShopStore';

interface ShopLedgerModalProps {
  stall: EmpressMarketStallRig;
  shopState: MarketShopState;
  onBuy: (item: { name: string; unit: string; pricePkr: number }) => PurchaseResult;
  onClose: () => void;
}

export const ShopLedgerModal: React.FC<ShopLedgerModalProps> = ({
  stall,
  shopState,
  onBuy,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'goods' | 'satchel'>('goods');
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);

  const satchelEntries = useMemo(
    () => Object.values(shopState.satchel).sort((a, b) => a.name.localeCompare(b.name)),
    [shopState.satchel],
  );
  const totalSatchelItems = useMemo(() => getSatchelItemCount(shopState), [shopState]);
  const totalSatchelValue = useMemo(() => getSatchelTotalValue(shopState), [shopState]);

  const handlePurchase = (item: { name: string; unit: string; pricePkr: number }) => {
    const result = onBuy(item);
    if (result.ok) {
      setNotice({
        text: `Added ${item.name} (${formatPkr(result.pricePkr)}) to your satchel.`,
        tone: 'ok',
      });
    } else if (result.reason === 'insufficient_funds') {
      setNotice({
        text: `Not enough funds for ${item.name} (${formatPkr(result.pricePkr)}).`,
        tone: 'warn',
      });
    } else {
      setNotice({
        text: `Could not purchase ${item.name}.`,
        tone: 'warn',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0C0D0F]/70 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-ledger-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-[#C8A97E]/65 bg-[#141517]/95 text-[#E8DFD1] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#C8A97E]/25 bg-[#1B1D21] px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded border border-[#C8A97E]/50 bg-[#23262B]">
              <Store className="h-4.5 w-4.5 text-[#E5A93C]" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-[#C8A97E]/45 bg-[#23262B] px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#E5A93C]">
                  {stall.stallNumber}
                </span>
                <span className="text-[11px] uppercase tracking-wider text-[#9A948A]">
                  {stall.wingLabel}
                </span>
              </div>
              <h2
                id="shop-ledger-title"
                className="mt-1 font-serif text-lg font-bold tracking-tight text-[#F5EFE2]"
              >
                {stall.tradeName}
              </h2>
              <p className="text-xs text-[#C8A97E]/90">Proprietor: {stall.vendorName}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close stall ledger"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded border border-[#C8A97E]/30 bg-[#23262B] text-[#C8A97E] transition-colors hover:border-[#E5A93C] hover:text-[#F5EFE2]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Wallet bar + Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C8A97E]/20 bg-[#17191C] px-5 py-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('goods')}
              className={`flex cursor-pointer items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'goods'
                  ? 'border border-[#C8A97E]/60 bg-[#23262B] text-[#F5EFE2]'
                  : 'border border-transparent text-[#9A948A] hover:text-[#E8DFD1]'
              }`}
            >
              <Store className="h-3.5 w-3.5 text-[#C8A97E]" aria-hidden="true" />
              Stall Goods
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('satchel')}
              className={`flex cursor-pointer items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'satchel'
                  ? 'border border-[#C8A97E]/60 bg-[#23262B] text-[#F5EFE2]'
                  : 'border border-transparent text-[#9A948A] hover:text-[#E8DFD1]'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5 text-[#C8A97E]" aria-hidden="true" />
              My Satchel ({totalSatchelItems})
            </button>
          </div>

          <div className="flex items-center gap-1.5 rounded border border-[#C8A97E]/35 bg-[#1E2025] px-2.5 py-1">
            <Wallet className="h-3.5 w-3.5 text-[#E5A93C]" aria-hidden="true" />
            <span className="font-mono text-xs font-semibold text-[#E5A93C]">
              {formatPkr(shopState.walletPkr)}
            </span>
          </div>
        </div>

        {/* Inline transaction feedback */}
        {notice && (
          <div
            className={`flex items-center gap-2 border-b px-5 py-2 text-xs ${
              notice.tone === 'ok'
                ? 'border-[#5a7838]/40 bg-[#1c2618] text-[#dcecc7]'
                : 'border-[#D97724]/45 bg-[#291e14] text-[#f5d5b3]'
            }`}
            role="status"
            aria-live="polite"
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{notice.text}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {activeTab === 'goods' ? (
            <div className="divide-y divide-[#C8A97E]/15">
              {stall.goods.map((item) => {
                const key = buildSatchelKey(stall.id, item.name);
                const owned = shopState.satchel[key]?.qty ?? 0;
                const canAfford = shopState.walletPkr >= item.pricePkr;

                return (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#F5EFE2]">
                          {item.name}
                        </span>
                        {owned > 0 && (
                          <span className="rounded border border-[#C8A97E]/35 bg-[#23262B] px-1.5 py-0.5 font-mono text-[10px] text-[#C8A97E]">
                            In satchel: {owned}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-[#9A948A]">
                        Per {item.unit}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <span className="font-mono text-xs font-semibold text-[#E5A93C]">
                        {formatPkr(item.pricePkr)}
                      </span>
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => handlePurchase(item)}
                        className={`rounded border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          canAfford
                            ? 'cursor-pointer border-[#C8A97E]/65 bg-[#23262B] text-[#F5EFE2] hover:border-[#E5A93C] hover:bg-[#2F333A]'
                            : 'cursor-not-allowed border-[#9A948A]/25 bg-[#1B1D21] text-[#6E6A63]'
                        }`}
                      >
                        Buy
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : satchelEntries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <Package className="h-8 w-8 text-[#C8A97E]/45" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-[#E8DFD1]">
                Your satchel is empty
              </p>
              <p className="mt-1 text-xs text-[#9A948A]">
                Purchase spices, textiles, attar, books, or bakery goods from any stall.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#C8A97E]/15">
              {satchelEntries.map((entry) => (
                <div
                  key={entry.key}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#F5EFE2]">
                        {entry.name}
                      </span>
                      <span className="font-mono text-xs text-[#E5A93C]">
                        ×{entry.qty}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#9A948A]">
                      {entry.tradeName} ({entry.stallNumber}) · {entry.unit}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-[#C8A97E]">
                    {formatPkr(entry.qty * entry.lastPricePkr)}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between pt-3 text-xs">
                <span className="uppercase tracking-wider text-[#9A948A]">
                  Total Satchel Value
                </span>
                <span className="font-mono font-semibold text-[#E5A93C]">
                  {formatPkr(totalSatchelValue)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#C8A97E]/20 bg-[#17191C] px-5 py-2.5 text-[11px] text-[#9A948A]">
          <span>Press Esc to return to Empress Market</span>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer font-medium text-[#C8A97E] transition-colors hover:text-[#E5A93C]"
          >
            Close Ledger
          </button>
        </div>
      </div>
    </div>
  );
};
