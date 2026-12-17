(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.KakeiboSnapshot = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function isNonNegativeInteger(value) {
    return Number.isInteger(value) && value >= 0;
  }

  function validateSnapshot(snapshot) {
    const errors = [];
    if (!isRecord(snapshot)) return ['スナップショットがJSONオブジェクトではありません'];
    if (snapshot.schema_version !== 1) errors.push('schema_version は 1 が必要です');
    if (snapshot.type !== 'kakeibo_snapshot') errors.push('type は kakeibo_snapshot が必要です');
    if (!snapshot.generated_at || Number.isNaN(Date.parse(snapshot.generated_at))) {
      errors.push('generated_at が日時として読めません');
    }

    const period = snapshot.current_period;
    if (!isRecord(period)) {
      errors.push('current_period がありません');
      return errors;
    }
    if (!period.start || !period.end) errors.push('current_period.start / end が必要です');
    if (period.salary_jpy !== undefined && !(period.salary_jpy === null || isNonNegativeInteger(period.salary_jpy))) {
      errors.push('salary_jpy は未入力なら null、入力済みなら0以上の整数が必要です');
    }
    if (period.income_jpy !== undefined && !isNonNegativeInteger(period.income_jpy)) {
      errors.push('income_jpy は0以上の整数が必要です');
    }
    if (period.balance_jpy !== undefined && !Number.isInteger(period.balance_jpy)) {
      errors.push('balance_jpy は整数が必要です');
    }
    if (period.balance_jpy === undefined && period.income_jpy === undefined) {
      errors.push('balance_jpy か income_jpy のどちらかが必要です');
    }
    for (const key of ['expense_jpy', 'personal_jpy']) {
      if (!isNonNegativeInteger(period[key])) errors.push(`${key} は0以上の整数が必要です`);
    }
    if (!isRecord(period.allowance)) {
      errors.push('allowance がありません');
    } else {
      for (const key of ['budget_jpy', 'used_jpy']) {
        if (period.allowance[key] !== undefined && !(period.allowance[key] === null || isNonNegativeInteger(period.allowance[key]))) {
          errors.push(`allowance.${key} は null または0以上の整数が必要です`);
        }
      }
      if (!(period.allowance.remaining_jpy === null || Number.isInteger(period.allowance.remaining_jpy))) {
        errors.push('allowance.remaining_jpy は null または整数が必要です');
      }
      if (period.allowance.usage_percent !== undefined && !(typeof period.allowance.usage_percent === 'number' && period.allowance.usage_percent >= 0)) {
        errors.push('allowance.usage_percent は0以上の数値が必要です');
      }
    }
    if (!Array.isArray(period.categories)) errors.push('categories は配列が必要です');
    if (!Array.isArray(period.transactions)) errors.push('transactions は配列が必要です');
    return errors;
  }

  function summarizeForCache(snapshot) {
    const period = snapshot.current_period;
    return {
      schema_version: 1,
      type: 'kakeibo_snapshot',
      generated_at: snapshot.generated_at,
      current_period: {
        start: period.start,
        end: period.end,
        balance_jpy: period.balance_jpy ?? (period.income_jpy - period.expense_jpy),
        expense_jpy: period.expense_jpy,
        personal_jpy: period.personal_jpy,
        allowance: {
          remaining_jpy: period.allowance.remaining_jpy,
          usage_percent: period.allowance.usage_percent ?? allowanceUsagePercent(period.allowance),
        },
        categories: period.categories.map((category) => ({ ...category })),
        transactions: [],
      },
      past_periods: Array.isArray(snapshot.past_periods) ? snapshot.past_periods : [],
      cache_summary_only: true,
    };
  }

  function allowanceUsagePercent(allowance) {
    if (!allowance) return 0;
    if (typeof allowance.usage_percent === 'number') {
      return Math.min(100, Math.max(0, allowance.usage_percent));
    }
    if (!allowance.budget_jpy) return 0;
    return Math.min(100, Math.max(0, (allowance.used_jpy / allowance.budget_jpy) * 100));
  }

  return { validateSnapshot, summarizeForCache, allowanceUsagePercent };
});
