import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts';
import {
  billingPeriodFor,
  describePeriod,
  normalizeCycleDay,
  previousBillingPeriod,
  todayInSaoPaulo,
} from './billingPeriod.ts';

Deno.test('ciclo no dia 1 é o mês civil', () => {
  assertEquals(billingPeriodFor(1, '2026-12-05'), {
    start: '2026-12-01',
    end: '2027-01-01',
    label: '2026-12',
  });
});

Deno.test('antes do dia do ciclo, o ciclo vigente começou no mês anterior', () => {
  assertEquals(billingPeriodFor(10, '2026-12-05'), {
    start: '2026-11-10',
    end: '2026-12-10',
    label: '2026-11',
  });
});

Deno.test('no próprio dia do ciclo começa um ciclo novo', () => {
  assertEquals(billingPeriodFor(10, '2026-12-10').start, '2026-12-10');
});

Deno.test('virada de ano para trás e para frente', () => {
  assertEquals(billingPeriodFor(15, '2027-01-03'), {
    start: '2026-12-15',
    end: '2027-01-15',
    label: '2026-12',
  });
});

Deno.test('ciclo anterior encosta no atual', () => {
  const atual = billingPeriodFor(10, '2026-12-05');
  const anterior = previousBillingPeriod(10, atual);
  assertEquals(anterior, { start: '2026-10-10', end: '2026-11-10', label: '2026-10' });
  assertEquals(anterior.end, atual.start);
});

Deno.test('dia de ciclo inválido cai no dia 1', () => {
  assertEquals(normalizeCycleDay(null), 1);
  assertEquals(normalizeCycleDay(31), 1);
  assertEquals(normalizeCycleDay('7'), 7);
});

Deno.test('hoje é o dia de Brasília, não o de UTC', () => {
  // 01:30 UTC de 06/12 ainda é 22:30 de 05/12 em São Paulo.
  assertEquals(todayInSaoPaulo(new Date('2026-12-06T01:30:00Z')), '2026-12-05');
});

Deno.test('descrição usa o último dia inclusivo', () => {
  assertEquals(describePeriod(billingPeriodFor(5, '2026-12-01')), '05/11 a 04/12');
  assertEquals(describePeriod(billingPeriodFor(1, '2026-12-01')), '01/12 a 31/12');
});
