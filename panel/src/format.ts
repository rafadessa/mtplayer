export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

const REASONS: Record<string, string> = {
  purchase: 'Compra de usuários',
  code_created: 'Código cadastrado',
  code_removed: 'Código removido',
  admin_adjust: 'Ajuste do administrador',
};

export function reasonLabel(reason: string): string {
  return REASONS[reason] || reason;
}

const PURCHASE_STATUS: Record<string, string> = {
  pending: 'Aguardando pagamento',
  paid: 'Pago',
  cancelled: 'Cancelada',
  expired: 'Expirada',
};

export function purchaseStatusLabel(status: string, creditedAt: string | null): string {
  if (creditedAt) return 'Pago';
  return PURCHASE_STATUS[status] || status;
}
