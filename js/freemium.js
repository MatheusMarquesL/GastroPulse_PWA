import { $, toast, openSheet, closeSheet, lightDismiss } from './ui.js';
import { bus, emit, redeemedToday, redeemCoupon } from './store.js';
import { haptic } from './native.js';

const LS_PLAN = 'gp.plan';
export const FREE_DAILY_COUPONS = 2;

const previewPlan = new URLSearchParams(location.search).get('preview');
export const getPlan = () => {
  if (previewPlan === 'free' || previewPlan === 'pro') return previewPlan;
  return localStorage.getItem(LS_PLAN) === 'pro' ? 'pro' : 'free';
};
export const isPro = () => getPlan() === 'pro';

function setPlan(plan) {
  localStorage.setItem(LS_PLAN, plan);
  paintBadge(true);
  emit('plan', plan);
}

function paintBadge(animate = false) {
  const badge = $('#plan-badge');
  const pro = isPro();
  badge.dataset.plan = pro ? 'pro' : 'free';
  badge.textContent = pro ? 'PRO' : 'Free';
  badge.setAttribute('aria-label', pro ? 'Plano PRO ativo — gerenciar assinatura' : 'Plano Free — conhecer o GastroPulse Pass');
  if (animate) {
    badge.classList.remove('unlocked');
    void badge.offsetWidth;
    badge.classList.add('unlocked');
  }
}

let pendingResolve = null;

export function openProModal(reason = 'Desbloqueie a experiência completa.') {
  const dlg = $('#pro-modal');
  $('#pro-reason').textContent = reason;
  const pro = isPro();
  $('#pro-activate').hidden = pro;
  $('#pro-cancel').hidden = !pro;
  if (pro) $('#pro-reason').textContent = 'Seu GastroPulse Pass está ativo. Obrigado! ✨';
  openSheet(dlg);
  return new Promise((resolve) => { pendingResolve = resolve; });
}

export function initFreemium() {
  paintBadge();
  const dlg = $('#pro-modal');
  lightDismiss(dlg);
  $('#plan-badge').addEventListener('click', () => openProModal());

  dlg.addEventListener('close', () => {
    const v = dlg.returnValue;
    if (v === 'activate') {
      setPlan('pro');
      haptic('success');
      toast('GastroPulse Pass ativado! Tudo desbloqueado.', { type: 'gold' });
    } else if (v === 'downgrade') {
      setPlan('free');
      toast('Você voltou ao plano Free.');
    }
    pendingResolve?.(v === 'activate');
    pendingResolve = null;
  });

  dlg.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    closeSheet(dlg, e.submitter?.value || 'cancel');
  });
}

export async function couponQuota() {
  const used = (await redeemedToday()).length;
  if (isPro()) return { used, limit: Infinity, left: Infinity };
  return { used, limit: FREE_DAILY_COUPONS, left: Math.max(0, FREE_DAILY_COUPONS - used) };
}

export async function tryRedeem(coupon, el) {
  const already = (await redeemedToday()).some((c) => c.cupomId === coupon.id);
  if (already) { toast('Você já resgatou este cupom hoje.'); return null; }

  const q = await couponQuota();
  if (q.left <= 0) {
    haptic('error');
    el?.classList.remove('shake'); void el?.offsetWidth; el?.classList.add('shake');
    toast(`Limite de ${FREE_DAILY_COUPONS} cupons/dia do plano Free atingido.`, { type: 'error', action: 'Ver PRO', onAction: () => openProModal('Resgate cupons sem limite com o GastroPulse Pass.') });
    return null;
  }
  const rec = await redeemCoupon(coupon);
  haptic('tap');
  return rec;
}

bus.addEventListener('plan', () => document.documentElement.dataset.plan = getPlan());
document.documentElement.dataset.plan = getPlan();
