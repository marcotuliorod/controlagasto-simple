import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts';
import { categoryIncreases, goalAlert } from './goalAlert.ts';

Deno.test('abaixo de 80% não avisa', () => {
  assertEquals(goalAlert(790, 1000), null);
});

Deno.test('sem meta ou sem gasto não avisa', () => {
  assertEquals(goalAlert(500, 0), null);
  assertEquals(goalAlert(0, 1000), null);
});

Deno.test('80% avisa proximidade', () => {
  const alerta = goalAlert(800, 1000)!;
  assertEquals(alerta.type, 'GOAL_80');
  assertEquals(alerta.percentage, 80);
});

Deno.test('100% ou mais avisa estouro, sem comemorar', () => {
  const alerta = goalAlert(1630, 1000)!;
  assertEquals(alerta.type, 'GOAL_100');
  assertEquals(alerta.percentage, 163);
  assertEquals(/atingiu|parab|🎉/i.test(`${alerta.title} ${alerta.body}`), false);
});

Deno.test('valores no formato brasileiro', () => {
  const alerta = goalAlert(1234.5, 1000)!;
  assertEquals(alerta.body.includes('1.234,50'), true);
});

Deno.test('variação: só aumento de 20% ou mais sobre ciclo anterior com gasto', () => {
  const atual = {
    mercado: { total: 600, name: 'Mercado' },
    lazer: { total: 110, name: 'Lazer' },
    nova: { total: 300, name: 'Nova' },
    saude: { total: 50, name: 'Saúde' },
  };
  const anterior = {
    mercado: { total: 400, name: 'Mercado' },
    lazer: { total: 100, name: 'Lazer' },
    saude: { total: 200, name: 'Saúde' },
  };
  assertEquals(categoryIncreases(atual, anterior), [
    {
      category_id: 'mercado',
      category_name: 'Mercado',
      current_amount: 600,
      previous_amount: 400,
      variation_percent: 50,
    },
  ]);
});
