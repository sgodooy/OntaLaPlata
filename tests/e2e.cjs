// Prueba de punta a punta en el navegador: node tests/e2e.cjs (con la app servida en el puerto 8080).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const URL = process.env.URL || 'http://localhost:8080/';
const SHOTS = process.env.SHOTS;
const n = (t) => parseInt(t.replace(/[^\d-]/g, ''), 10);

(async () => {
  const b = await chromium.launch();
  // Sin animaciones, para leer las cifras ya quietas; los efectos se prueban al final con movimiento.
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: 'America/Bogota', reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  const errores = [];
  p.on('pageerror', (e) => errores.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const leer = async () => ({ libre: n(await p.textContent('#libre')), cuentas: n(await p.textContent('#en-cuentas')), dueno: n(await p.textContent('#con-dueno')) });
  const chip = (txt, grupo = 0) => p.locator('#hoja fieldset').nth(grupo).locator('label.chip', { hasText: txt }).click();
  const guardar = async () => { await p.click('#hoja form button.btn:not(.peligro):not(.sec)'); await p.waitForSelector('#fondo', { state: 'hidden' }); };
  const ir = async (r) => { await p.goto(URL + '#' + r); await p.waitForTimeout(80); };

  await p.goto(URL);
  await p.waitForSelector('#setup');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/1-configuracion.png', fullPage: true });
  for (const [c, v] of [['Bancolombia', '500000'], ['Nequi', '20000'], ['Nu', '30000'], ['Efectivo', '10000']]) await p.locator('#setup label.campo', { hasText: c }).first().locator('input').fill(v);
  assert.match(await p.textContent('#chequeo'), /Sobran \$257\.000/);
  // la quincena simulada empezó hace cinco días, como cuando se configura la app a mitad de quincena
  const haceCinco = await p.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(Date.now() - 5 * 864e5)));
  await p.fill('#setup input[name=inicio]', haceCinco);
  await p.click('#setup > button.btn');
  await p.waitForSelector('#libre');
  // la primera vez aparece el recorrido guiado y tapa la app
  await p.waitForSelector('.tour .t-carta');
  assert.match(await p.textContent('.t-carta'), /1 de 10/);
  await p.click('.t-carta [data-t=sig]');
  assert.match(await p.textContent('.t-carta'), /¿Onta la plata\?/);
  const caja = async (s) => p.locator(s).boundingBox();
  const aro = await caja('.t-aro'), heroe = await caja('.heroe'), carta = await caja('.t-carta');
  assert.ok(Math.abs(aro.x - (heroe.x - 6)) < 2 && Math.abs(aro.height - (heroe.height + 12)) < 2, 'el aro rodea el resumen');
  assert.ok(carta.y >= aro.y + aro.height || carta.y + carta.height <= aro.y, 'la carta no tapa lo que explica');
  if (SHOTS) { await p.waitForTimeout(300); await p.screenshot({ path: SHOTS + '/7-recorrido.png' }); }
  await p.click('.t-carta [data-t=sig]'); await p.click('.t-carta [data-t=atras]');
  assert.match(await p.textContent('.t-carta'), /2 de 10/);
  for (let k = 0; k < 2; k++) await p.click('.t-carta [data-t=sig]');
  assert.match(await p.textContent('.t-carta'), /Anote todo aquí/);
  if (SHOTS) { await p.waitForTimeout(300); await p.screenshot({ path: SHOTS + '/8-recorrido-boton.png' }); }
  for (let k = 0; k < 5; k++) {
    await p.click('.t-carta [data-t=sig]');
    const c = await caja('.t-carta');
    assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.width <= 390 && c.y + c.height <= 844, 'la carta cabe en la pantalla');
  }
  await p.click('.t-carta [data-t=sig]');
  assert.match(await p.textContent('.t-carta'), /10 de 10/);
  await p.click('.t-carta [data-t=sig]');
  await p.waitForSelector('.tour', { state: 'detached' });
  await p.waitForSelector('#hoja input[name=valor]'); // termina abriendo el registro del primer movimiento
  await p.click('#hoja .cerrar');
  await p.reload(); await p.waitForSelector('#libre'); await p.waitForTimeout(200);
  assert.equal(await p.locator('.tour').count(), 0, 'el recorrido no se repite');
  await p.goto(URL + '#ajustes'); await p.click('[data-a=recorrido]');
  await p.waitForSelector('.tour'); await p.click('.t-carta [data-t=saltar]');
  assert.equal(await p.locator('.tour').count(), 0);
  const t0 = await leer();
  assert.equal(t0.cuentas, 560000);
  assert.equal(t0.libre + t0.dueno, t0.cuentas);

  // 1. gasto: baja el saldo y el presupuesto
  await p.click('#fab'); await p.fill('#hoja input[name=valor]', '15000');
  await chip('Almuerzos', 0); await chip('Bancolombia', 1); await guardar();
  const t1 = await leer();
  assert.equal(t1.cuentas, 545000); assert.equal(t1.libre, t0.libre);
  await ir('presupuestos');
  assert.match(await p.textContent('.pres[data-a=ed-pres]'), /Gastado \$15\.000 de \$225\.000/);
  assert.match(await p.textContent('.pres[data-a=ed-pres]'), /Le quedan 14 almuerzos/);

  // atajo «lo de siempre»: un toque llena categoría, cuenta y valor
  await p.click('#fab'); await p.waitForSelector('#hoja .atajo');
  assert.match(await p.textContent('#hoja .atajo'), /Almuerzos.*Bancolombia.*\$15\.000/s);
  await p.click('#hoja .atajo'); await p.waitForTimeout(150);
  assert.equal(await p.inputValue('#hoja input[name=valor]'), '15.000');
  assert.equal(await p.locator('#hoja label.chip', { hasText: 'Almuerzos' }).locator('input').isChecked(), true);
  assert.equal(await p.locator('#hoja fieldset').nth(1).locator('label.chip', { hasText: 'Bancolombia' }).locator('input').isChecked(), true);
  await p.click('#hoja .cerrar');

  // 2. transferencia: no es gasto
  await ir('inicio');
  await p.click('#fab'); await p.click('#hoja .tabs button[data-t=transferencia]'); await p.fill('#hoja input[name=valor]', '100000');
  await chip('Bancolombia', 0); await chip('Nu', 1); await guardar();
  const t2 = await leer();
  assert.deepEqual(t2, t1);
  assert.match(await p.textContent('#vista'), /Gastos del periodo.*\$15\.000/s);

  // 3. reserva: no baja el saldo
  await ir('reservas');
  await p.click('[data-a=nueva-reserva]'); await p.fill('#hoja input[name=nombre]', 'Regalo'); await p.fill('#hoja input[name=monto]', '40000'); await guardar();
  await ir('inicio');
  const t3 = await leer();
  assert.equal(t3.cuentas, t2.cuentas); assert.equal(t3.libre, t2.libre - 40000);

  // 4. pagar una reserva: un solo descuento
  await p.locator('.fila', { hasText: 'Arriendo' }).locator('[data-a=pagar]').click();
  await chip('Bancolombia', 0); await guardar();
  const t4 = await leer();
  assert.equal(t4.cuentas, t3.cuentas - 350000); assert.equal(t4.libre, t3.libre);
  assert.equal(await p.locator('.fila', { hasText: 'Arriendo' }).locator('[data-a=pagar]').count(), 0);

  // 4b. servicios por partes: abonar, abonar y dar por saldada, desde el calendario
  await ir('reservas');
  await p.click('[data-a=nueva-reserva]'); await p.fill('#hoja input[name=nombre]', 'Servicios del mes'); await p.fill('#hoja input[name=monto]', '100000');
  await p.fill('#hoja input[name=vence]', '2026-11-28'); await guardar();
  await p.click('.cal-dia[data-f="2026-11-28"]');
  const fila = p.locator('.cal-det .fila', { hasText: 'Servicios del mes' });
  await fila.locator('[data-a=pagar]').click(); await p.fill('#hoja input[name=valor]', '40000'); await chip('Bancolombia', 0);
  await p.click('#hoja button[value=abonar]'); await p.waitForSelector('#fondo', { state: 'hidden' });
  assert.match(await fila.textContent(), /Abonado \$40\.000 de \$100\.000 · faltan \$60\.000/);
  assert.equal(await p.locator('.cal-dia[data-f="2026-11-28"] i.p-parcial').count(), 1);
  await ir('inicio'); const t4b = await leer();
  assert.equal(t4b.cuentas, t4.cuentas - 40000); assert.equal(t4b.libre, t4.libre - 100000); // la reserva nueva aparta 100.000; el abono no vuelve a restar
  await ir('reservas'); await p.click('.cal-dia[data-f="2026-11-28"]');
  await fila.locator('[data-a=pagar]').click(); await p.fill('#hoja input[name=valor]', '50000'); await chip('Bancolombia', 0);
  await p.click('#hoja button[value=cerrar]'); await p.waitForSelector('#fondo', { state: 'hidden' });
  assert.equal(await p.locator('.cal-dia[data-f="2026-11-28"] i.p-pagada').count(), 1);
  await ir('inicio'); const t4c = await leer();
  assert.equal(t4c.cuentas, t4.cuentas - 90000); assert.equal(t4c.libre, t4.libre - 90000); // saldada en 90.000: los 10.000 que sobraron vuelven a lo libre
  await ir('movimientos'); await p.fill('[data-f=q]', 'Servicios del mes');
  assert.equal(await p.locator('#lista-movs button.fila').count(), 2);
  assert.match(await p.textContent('#lista-movs'), /Gasto fijo \(reserva\)/);
  await p.fill('[data-f=q]', '');
  // la prueba sigue con los totales de antes: se deshacen los dos abonos
  for (let k = 0; k < 2; k++) { await p.locator('#lista-movs button.fila', { hasText: 'Servicios del mes' }).first().click(); await p.click('#hoja [data-a=borrar-mov]'); await p.waitForSelector('#fondo', { state: 'hidden' }); }
  await ir('reservas'); await p.click('.cal-dia[data-f="2026-11-28"]');
  await fila.locator('[data-a=ed-reserva]').click(); await p.click('#hoja [data-a=cancelar-reserva]'); await p.waitForSelector('#fondo', { state: 'hidden' });
  await ir('inicio'); assert.deepEqual(await leer(), t4);

  // 5. prestar y recibir la deuda
  await p.click('#fab'); await p.click('#hoja .tabs button[data-t=prestamo]'); await p.fill('#hoja input[name=valor]', '50000');
  await p.fill('#hoja input[name=persona]', 'Un amigo'); await chip('Bancolombia', 0); await guardar();
  const t5 = await leer();
  assert.equal(t5.cuentas, t4.cuentas - 50000);
  await ir('reservas');
  await p.click('[data-a=cobrar]'); await chip('Nequi', 0); await guardar();
  await ir('inicio');
  const t6 = await leer();
  assert.equal(t6.cuentas, t4.cuentas); assert.equal(t6.libre, t4.libre);
  assert.match(await p.textContent('#vista'), /Gastos del periodo.*\$365\.000/s);
  assert.match(await p.textContent('#vista'), /Ingresos del periodo.*\$1\.000\.000/s);
  if (SHOTS) await p.screenshot({ path: SHOTS + '/2-inicio.png', fullPage: true });

  // 6. cerrar y volver a abrir
  await p.close();
  const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errores.push(e.message));
  await p2.goto(URL); await p2.waitForSelector('#libre');
  assert.equal(n(await p2.textContent('#libre')), t6.libre); assert.equal(n(await p2.textContent('#en-cuentas')), t6.cuentas);
  await p2.goto(URL + '#movimientos'); await p2.waitForSelector('#lista-movs');
  assert.equal(await p2.locator('#lista-movs button.fila').count(), 5);
  if (SHOTS) {
    await p2.screenshot({ path: SHOTS + '/3-movimientos.png', fullPage: true });
    for (const r of ['presupuestos', 'reservas', 'analisis']) { await p2.goto(URL + '#' + r); await p2.waitForTimeout(100); await p2.screenshot({ path: `${SHOTS}/4-${r}.png`, fullPage: true }); }
    await p2.goto(URL + '#inicio'); await p2.click('#fab'); await p2.waitForTimeout(250); await p2.screenshot({ path: SHOTS + '/5-registrar.png' });
    await p2.setViewportSize({ width: 1280, height: 800 }); await p2.keyboard.press('Escape'); await p2.screenshot({ path: SHOTS + '/6-computador.png', fullPage: true });
  }

  // 7. el resto de formularios
  const q = p2; q.on('dialog', (d) => d.accept());
  const chip2 = (txt, g = 0) => q.locator('#hoja fieldset').nth(g).locator('label.chip', { hasText: txt }).click();
  const ok2 = async () => { await q.click('#hoja form button.btn:not(.peligro):not(.sec)'); await q.waitForSelector('#fondo', { state: 'hidden' }); };
  const va = async (r) => { await q.goto(URL + '#' + r); await q.waitForTimeout(80); };
  const tot = async () => { await va('inicio'); return { libre: n(await q.textContent('#libre')), cuentas: n(await q.textContent('#en-cuentas')) }; };
  await q.setViewportSize({ width: 390, height: 844 });
  const a0 = await tot();
  // me invitaron: no mueve nada
  await q.click('#fab'); await q.click('#hoja .tabs button[data-t=invitacion]'); await ok2();
  assert.deepEqual(await tot(), a0);
  // ingreso sin abrir quincena: sube el saldo y la plata libre
  await q.click('#fab'); await q.click('#hoja .tabs button[data-t=ingreso]'); await q.fill('#hoja input[name=valor]', '1000000');
  await chip2('Bancolombia'); assert.equal(await q.isChecked('#hoja input[name=nueva]'), false); await ok2();
  const a1 = await tot();
  assert.equal(a1.cuentas, a0.cuentas + 1000000); assert.equal(a1.libre, a0.libre + 1000000);
  // editar el gasto del almuerzo a 30.000 y luego eliminarlo
  await va('movimientos');
  await q.locator('#lista-movs button.fila', { hasText: 'Almuerzos · ' }).first().click();
  await q.fill('#hoja input[name=valor]', '30000'); await ok2();
  assert.equal((await tot()).cuentas, a1.cuentas - 15000);
  await va('movimientos');
  await q.locator('#lista-movs button.fila', { hasText: 'Almuerzos · ' }).first().click();
  await q.click('#hoja [data-a=borrar-mov]'); await q.waitForSelector('#fondo', { state: 'hidden' });
  assert.equal((await tot()).cuentas, a1.cuentas + 15000);
  // filtro de búsqueda
  await va('movimientos'); await q.fill('[data-f=q]', 'amigo');
  assert.equal(await q.locator('#lista-movs button.fila').count(), 2);
  await q.fill('[data-f=q]', '');
  // un gasto de ayer queda en su propio día, también con el filtro puesto
  await q.click('#fab'); await q.fill('#hoja input[name=valor]', '12000'); await chip2('Almuerzos', 0); await chip2('Bancolombia', 1);
  await q.locator('#hoja [data-a=poner-fecha]', { hasText: 'Ayer' }).click(); await ok2();
  await va('movimientos');
  const dias = await q.locator('#lista-movs .dia').count();
  assert.ok(dias >= 2, 'los días salen separados');
  // varias categorías a la vez
  const filas = () => q.locator('#lista-movs button.fila').count();
  const todas = await filas();
  await q.click('.filtro-cats summary');
  await q.locator('.filtro-cats label.chip', { hasText: 'Almuerzos' }).click();
  const soloAlm = await filas();
  await q.locator('.filtro-cats label.chip', { hasText: 'Gastos fijos' }).click();
  const conFijos = await filas();
  assert.equal(await q.locator('#lista-movs .dia').count(), 2, 'con filtro los días siguen separados');
  assert.ok(soloAlm >= 1 && conFijos === soloAlm + 1 && conFijos < todas, `filtro de categorías: ${soloAlm}, ${conFijos}, ${todas}`);
  assert.match(await q.textContent('#resumen-cats'), /Categorías \(2\): Almuerzos, Gastos fijos/);
  await q.locator('.filtro-cats label.chip', { hasText: 'Almuerzos' }).click();
  assert.equal(await filas(), 1);
  await q.click('[data-a=limpiar-filtros]');
  assert.equal(await filas(), todas);
  assert.match(await q.textContent('#resumen-cats'), /todas/);
  // un filtro de fecha que deja la lista vacía se puede quitar desde ahí mismo
  assert.equal(await q.locator('[data-f=desde].vacia').count(), 1);
  await q.fill('[data-f=desde]', '2030-01-01');
  assert.equal(await q.locator('[data-f=desde].vacia').count(), 0);
  assert.equal(await q.locator('#lista-movs button.fila').count(), 0);
  await q.click('[data-a=limpiar-filtros]');
  assert.ok(await q.locator('#lista-movs button.fila').count() >= 5);
  assert.equal(await q.inputValue('[data-f=desde]'), '');
  // presupuesto: cambiarlo deja historial; categoría nueva
  await va('presupuestos');
  await q.locator('.pres[data-a=ed-pres]', { hasText: 'Almuerzos' }).click(); await q.fill('#hoja input[name=monto]', '200000'); await ok2();
  await q.locator('.pres[data-a=ed-pres]', { hasText: 'Almuerzos' }).click();
  assert.match(await q.textContent('#hoja'), /\$225\.000 → \$200\.000/); await q.click('#hoja .cerrar');
  // Almuerzos por día: $18.000 por cada día de la quincena
  const libreAntes = (await tot()).libre; await va('presupuestos');
  await q.locator('.pres[data-a=ed-pres]', { hasText: 'Almuerzos' }).click();
  await q.fill('#hoja input[name=valorRef]', '18000'); await q.check('#hoja input[name=porDia]');
  assert.equal(await q.evaluate(() => document.querySelector('#hoja input[name=monto]').readOnly), true);
  await ok2();
  const diasQ = await q.evaluate(() => Number(document.querySelector('.pres[data-a=ed-pres]').textContent.match(/Automático: (\d+) días? que/)[1]));
  const queda = 'Quedan $' + String(diasQ * 18000).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (diasQ) assert.ok((await q.locator('.pres[data-a=ed-pres]', { hasText: 'Almuerzos' }).textContent()).includes(queda), queda);
  await q.locator('.pres[data-a=ed-pres]', { hasText: 'Almuerzos' }).click(); await q.uncheck('#hoja input[name=porDia]'); await q.fill('#hoja input[name=monto]', '200000'); await ok2();
  assert.equal((await tot()).libre, libreAntes); await va('presupuestos');
  await q.click('[data-a=nueva-cat]'); await q.fill('#hoja input[name=nombre]', 'Mascota'); await q.fill('#hoja input[name=monto]', '20000'); await ok2();
  assert.equal(await q.locator('.pres[data-a=ed-pres]', { hasText: 'Mascota' }).count(), 1);
  // obligación en dólares
  await va('reservas');
  await q.click('[data-a=nueva-ob]'); await q.fill('#hoja input[name=nombre]', 'Música'); await q.selectOption('#hoja select[name=moneda]', 'USD');
  await q.fill('#hoja input[name=valor]', '5'); await q.fill('#hoja input[name=dia]', '28'); await ok2();
  assert.match(await q.textContent('#vista'), /Música.*\$20\.000/s);
  // cada cuenta con su color; se puede cambiar el color y poner una imagen
  await va('inicio');
  const colorDe = (nombre) => q.evaluate((nm) => getComputedStyle([...document.querySelectorAll('.cuenta')].find((e) => e.textContent.includes(nm))).backgroundColor, nombre);
  assert.equal(await colorDe('Nu'), 'rgb(130, 10, 209)');
  assert.equal(await colorDe('Bancolombia'), 'rgb(33, 33, 32)');
  // los tres íconos cargan de verdad
  assert.equal(await q.evaluate(() => [...document.querySelectorAll('.cuenta img')].filter((i) => i.complete && i.naturalWidth === 180).length), 3);
  await va('cuentas');
  await q.locator('.tarjeta', { hasText: 'Efectivo' }).locator('[data-a=ed-cuenta]').click();
  await q.fill('#hoja input[name=color]', '#123456');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await q.setInputFiles('#hoja input[data-icono]', { name: 'logo.png', mimeType: 'image/png', buffer: png });
  await q.waitForSelector('#hoja .c-prev img'); await ok2();
  await va('inicio');
  assert.equal(await q.locator('.cuenta img').count(), 4);
  assert.equal(await q.evaluate(() => getComputedStyle(document.querySelector('.cuenta img[src^="data:"]').closest('.cuenta')).backgroundColor), 'rgb(18, 52, 86)');
  // cuadre de caja
  const a2 = await tot();
  await va('cuentas'); await q.click('[data-a=cuadre]');
  const real = q.locator('#hoja input.monto').first(); const calc = n(await real.inputValue());
  await real.fill(String(calc - 7000)); await ok2();
  const a3 = await tot();
  assert.equal(a3.cuentas, a2.cuentas - 7000);
  // pasar Servicios públicos de obligación a presupuesto
  await va('reservas');
  await q.locator('.fila', { hasText: 'Servicios públicos' }).locator('[data-a=ed-ob]').click();
  await q.click('#hoja [data-a=ob-a-presupuesto]'); await q.fill('#hoja input[name=monto]', '50000'); await ok2();
  assert.equal(await q.locator('.fila', { hasText: 'Servicios públicos' }).locator('[data-a=ed-ob]').count(), 0);
  await va('presupuestos');
  assert.match(await q.locator('.pres[data-a=ed-pres]', { hasText: 'Servicios públicos' }).textContent(), /de \$50\.000/);
  await q.click('#fab'); assert.equal(await q.locator('#hoja label.chip', { hasText: 'Servicios públicos' }).count(), 1); await q.click('#hoja .cerrar');
  a3.libre = (await tot()).libre; // cuánto cambia depende de si Servicios ya estaba reservado en la quincena; la regla la cubre core.test.js
  // aretes: deuda de $100.000 en cuotas semanales de $25.000
  const aSem = await tot(); await va('reservas');
  await q.click('[data-a=nueva-ob]'); await q.fill('#hoja input[name=nombre]', 'Aretes'); await q.fill('#hoja input[name=valor]', '25000');
  await q.selectOption('#hoja select[name=frecuencia]', 'semanal');
  assert.equal(await q.isVisible('#hoja select[name=diaSemana]'), true); assert.equal(await q.isVisible('#hoja input[name=dia]'), false);
  const hoyF = await q.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date()));
  const dSem = await q.evaluate((f) => { const [y, m, d] = f.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7; }, hoyF);
  await q.selectOption('#hoja select[name=diaSemana]', String(dSem)); await q.fill('#hoja input[name=desde]', hoyF);
  await q.fill('#hoja input[name=tope]', '100000'); await q.fill('#hoja input[name=pagadoAntes]', '25000'); await ok2();
  assert.match(await q.locator('.fila', { hasText: 'Aretes' }).last().textContent(), /Deuda: pagado \$25\.000 de \$100\.000 · faltan \$75\.000/);
  assert.equal(await q.locator(`.cal-dia[data-f="${hoyF}"] i`).count() >= 1, true); // la cuota de hoy sale en el calendario
  const apartado = aSem.libre - (await tot()).libre; // una cuota por cada semana que cae en la quincena
  assert.ok(apartado % 25000 === 0 && apartado >= 25000 && apartado <= 75000, 'apartado: ' + apartado);
  await va('reservas'); await q.locator('.fila', { hasText: 'Aretes' }).last().locator('[data-a=ed-ob]').click(); await q.click('#hoja [data-a=borrar-ob]');
  await q.waitForSelector('#fondo', { state: 'hidden' }); assert.deepEqual(await tot(), aSem);
  // catálogo de categorías en Ajustes: agregar, usar, quitar y recuperar
  await va('ajustes');
  await q.click('[data-a=cat-nueva]'); await q.fill('#hoja input[name=nombre]', 'Gatos'); await ok2();
  assert.equal(await q.locator('#catalogo .fila', { hasText: 'Gatos' }).count(), 1);
  await q.click('#fab');
  assert.equal(await q.locator('#hoja label.chip', { hasText: 'Gatos' }).count(), 1);
  await q.click('#hoja .cerrar');
  await q.locator('#catalogo .fila', { hasText: 'Gatos' }).locator('[data-a=cat-quitar]').click();
  await q.waitForFunction(() => !document.querySelector('#catalogo').textContent.includes('Gatos'));
  await q.locator('#catalogo .fila', { hasText: 'Almuerzos' }).locator('[data-a=cat-quitar]').click();
  await q.waitForSelector('#catalogo details');
  await q.click('#fab');
  assert.equal(await q.locator('#hoja label.chip', { hasText: 'Almuerzos' }).count(), 0);
  await q.click('#hoja .cerrar');
  await q.click('#catalogo details summary'); await q.click('[data-a=cat-recuperar]');
  await q.waitForFunction(() => !document.querySelector('#catalogo details'));
  assert.deepEqual(await tot(), a3);
  // copia de seguridad y modo revisión
  await va('ajustes');
  await va('ajustes');
  const [dl] = await Promise.all([q.waitForEvent('download'), q.click('[data-a=copia]')]);
  const ruta = await dl.path();
  const [fc] = await Promise.all([q.waitForEvent('filechooser'), q.click('[data-a=revision]')]);
  await fc.setFiles(ruta);
  await q.waitForSelector('body.revision');
  assert.equal(n(await q.textContent('#libre')), a3.libre);
  assert.equal(await q.locator('#fab').isVisible(), false);
  await q.click('[data-a=salir-revision]');
  assert.equal(await q.locator('#fab').isVisible(), true);
  // calendario: ver un día y anotar un gasto fijo mensual, con fechas relativas al inicio de la quincena
  await va('presupuestos');
  const [, dI, mI, yI] = (await q.$eval('select[data-c=perPres] option:checked', (o) => o.textContent)).match(/(\d+) (\w+) (\d{4})/);
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fecha = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
  const ini = fecha(+yI, MES.indexOf(mI), +dI), gym = fecha(+yI, MES.indexOf(mI), +dI + 3);
  const irA = async (f) => { // abre Reservas y mueve el calendario hasta el mes de esa fecha
    await va('reservas');
    for (let k = 0; k < 3 && !(await q.locator(`.cal-dia[data-f="${f}"]`).count()); k++) {
      const visto = await q.$eval('.cal-dia', (e) => e.dataset.f.slice(0, 7));
      await q.click(`[data-a=cal-mes][data-d="${visto < f.slice(0, 7) ? 1 : -1}"]`);
    }
    await q.click(`.cal-dia[data-f="${f}"]`);
  };
  await irA(ini);
  assert.match(await q.textContent('.cal-det'), /Arriendo/);
  await irA(gym); await q.click('[data-a=cal-nuevo]');
  await q.fill('#hoja input[name=nombre]', 'Gimnasio'); await q.fill('#hoja input[name=monto]', '60000'); await ok2();
  assert.match(await q.textContent('.cal-det'), /Gimnasio/);
  if (SHOTS) await q.screenshot({ path: SHOTS + '/9-calendario.png', fullPage: true });
  const a4 = await tot(); assert.equal(a4.libre, a3.libre - 60000);
  await va('reservas'); await q.click('[data-a=cal-mes][data-d="1"]');
  assert.ok(await q.locator('.cal-dia i.p-previsto').count() >= 3);
  // el arriendo se marca para pagarse solo el día del pago
  await va('reservas'); await q.locator('.fila', { hasText: 'Arriendo' }).last().locator('[data-a=ed-ob]').click();
  assert.equal(await q.isVisible('#hoja select[name=cuentaId]'), false);
  await q.check('#hoja input[name=alAbrir]'); assert.equal(await q.isVisible('#hoja select[name=cuentaId]'), true); await ok2();
  assert.match(await q.locator('.fila', { hasText: 'Arriendo' }).last().textContent(), /se paga sola desde la cuenta del sueldo/);
  // el pago abre una quincena nueva y muestra los créditos finales de la anterior
  await va('inicio'); await q.click('#fab'); await q.click('#hoja .tabs button[data-t=ingreso]'); await q.fill('#hoja input[name=valor]', '1000000');
  await chip2('Bancolombia'); await q.check('#hoja input[name=nueva]');
  await q.click('#hoja form button.btn:not(.peligro):not(.sec)');
  await q.waitForSelector('#hoja .creditos'); await q.click('#hoja [data-a=cerrar]');
  // el arriendo se pagó solo con el sueldo
  assert.match(await q.textContent('#aviso'), /Se pagaron solos: Arriendo/);
  assert.match(await q.textContent('#vista'), /Quincena desde el/);
  await va('presupuestos'); assert.equal(await q.locator('[data-a=deshacer-periodo]').count(), 1);
  assert.equal(await q.locator('.pres[data-a=ed-pres]').count(), 4); // incluye Servicios públicos, que ya es presupuesto
  const a5 = await tot(); assert.equal(a5.cuentas, a4.cuentas + 1000000 - 350000); // menos el arriendo, que se pagó solo
  // los días del calendario y los campos de fecha caben en su tarjeta, también en celulares angostos
  for (const ancho of [320, 375, 390]) {
    await q.setViewportSize({ width: ancho, height: 800 });
    for (const r of ['reservas', 'movimientos']) {
      await va(r);
      const fuera = await q.evaluate(() => [...document.querySelectorAll('.cal-dia, input[type=date]')].filter((el) => {
        const c = el.closest('.tarjeta, .filtros').getBoundingClientRect(), b = el.getBoundingClientRect();
        return b.left < c.left - 0.5 || b.right > c.right + 0.5;
      }).length);
      assert.equal(fuera, 0, `algo se sale del margen en ${r} a ${ancho}px`);
      assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `desborde en ${r} a ${ancho}px`);
    }
  }
  await q.setViewportSize({ width: 390, height: 844 });
  // caso real: un ingreso abrió una quincena sin querer; se deshace y el ingreso se queda
  await va('inicio'); await q.click('#fab'); await q.click('#hoja .tabs button[data-t=ingreso]');
  assert.equal(await q.isChecked('#hoja input[name=nueva]'), false, 'la casilla no viene marcada sola');
  await q.fill('#hoja input[name=valor]', '70000'); await chip2('Nequi'); await q.check('#hoja input[name=nueva]');
  const manana = await q.evaluate(() => { const d = new Date(Date.now() + 864e5); return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(d); });
  await q.fill('#hoja input[name=fecha]', manana);
  await q.click('#hoja form button.btn:not(.peligro):not(.sec)'); await q.waitForSelector('#hoja .creditos');
  await q.click('#hoja [data-a=deshacer-periodo]'); await q.waitForSelector('#fondo', { state: 'hidden' });
  const a6 = await tot();
  assert.equal(a6.cuentas, a5.cuentas + 70000);
  assert.match(await q.textContent('#vista'), /Quincena desde el/); // sigue abierta la misma de antes
  a5.libre += 70000;
  // ningún campo con letra menor de 16 px: en el iPhone, tocarlo acerca la pantalla y la deja corrida
  for (const r of ['movimientos', 'presupuestos', 'reservas', 'cuentas', 'ajustes']) {
    await va(r);
    const chicos = await q.$$eval('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=color]):not([type=file]), select, textarea',
      (els) => els.filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.name || e.dataset.f || e.tagName));
    assert.deepEqual(chicos, [], 'letra chica en ' + r);
  }
  // nada se desborda hacia los lados en el celular
  for (const r of ['inicio', 'movimientos', 'presupuestos', 'reservas', 'analisis', 'cuentas', 'ajustes']) {
    await va(r);
    assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'desborde en ' + r);
  }
  await va('inicio'); await q.reload(); await q.waitForSelector('#libre');
  assert.equal(n(await q.textContent('#libre')), a5.libre);
  // efectos: la pantalla «fuera del aire» se puede ver y cerrar; el encendido aparece y se va solo
  await va('ajustes'); await q.click('[data-a=ver-reposo]');
  await q.waitForSelector('.reposo'); assert.match(await q.textContent('.r-hora'), /^\d{2}:\d{2}$/);
  await q.click('.reposo'); assert.equal(await q.locator('.reposo').count(), 0);
  const ctx2 = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: 'America/Bogota' });
  const w = await ctx2.newPage(); w.on('pageerror', (e) => errores.push(e.message));
  await w.goto(URL); await w.waitForSelector('.encendido');
  if (SHOTS) { await w.waitForTimeout(1100); await w.screenshot({ path: SHOTS + '/11-encendido.png' }); }
  await w.waitForSelector('.encendido', { state: 'detached', timeout: 4000 });
  await w.waitForSelector('#setup');
  // otra persona, con otras cuentas: quita Nu, elige Daviplata y agrega una cuenta propia
  await w.locator('#setup label.chip', { hasText: /^Nu$/ }).click();
  assert.equal(await w.isVisible('#setup [data-saldo="2"]'), false);
  await w.locator('#setup label.chip', { hasText: 'Daviplata' }).click();
  await w.fill('#setup [data-saldo="3"] input', '45000');
  await w.fill('#setup input[name=inicio]', await w.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(Date.now() - 5 * 864e5))));
  await w.click('[data-a=otra-cuenta]'); await w.fill('#setup input[name=otraNombre]', 'Cooperativa'); await w.fill('#setup input[name=otraSaldo]', '12000');
  await w.click('#setup > button.btn');
  await w.waitForSelector('.tour'); await w.click('.t-carta [data-t=saltar]');
  await w.waitForTimeout(1200);
  assert.deepEqual(await w.$$eval('.cuentas .cuenta', (xs) => xs.map((x) => x.textContent.replace(/\s+/g, ''))), ['Bancolombia$0', 'Nequi$0', 'Daviplata$45.000', '$Efectivo$0', 'CCooperativa$12.000']);
  assert.equal(await w.$eval('.cuentas .cuenta:nth-child(3) img', (i) => i.complete && i.naturalWidth), 180); // ícono de Daviplata
  assert.match(await w.textContent('#libre'), /^-?\$[\d.]+$/);
  assert.equal(n(await w.textContent('#libre')), n(await w.textContent('#en-cuentas')) - n(await w.textContent('#con-dueno')), 'el número termina en el valor exacto');
  // cada sección tiene su color y cambiar de sección cambia de canal
  await w.click('#nav a[data-r=presupuestos]'); await w.waitForSelector('.canal');
  assert.match(await w.textContent('.c-osd'), /CH 03/);
  assert.equal(await w.evaluate(() => document.body.dataset.ruta), 'presupuestos');
  const fondo = (sel) => w.evaluate((s) => getComputedStyle(document.querySelector(s)).backgroundColor, sel);
  await w.waitForTimeout(400);
  assert.notEqual(await fondo('#nav a[data-r=presupuestos] svg'), await fondo('#nav a[data-r=inicio] svg'));
  if (SHOTS) await w.screenshot({ path: SHOTS + '/13-colores.png' });
  // pagar una reserva deja caer el sello
  await w.click('#nav a[data-r=inicio]');
  await w.locator('.fila', { hasText: 'Arriendo' }).locator('[data-a=pagar]').first().click();
  await w.locator('#hoja label.chip', { hasText: 'Bancolombia' }).click(); await w.click('#hoja form button.btn');
  await w.waitForSelector('.sello'); assert.match(await w.textContent('.sello'), /PAGADO/);
  if (SHOTS) { await w.waitForTimeout(450); await w.screenshot({ path: SHOTS + '/14-sello.png' }); }
  // cerrar una quincena sin pasarse: veredicto y papelitos
  await w.waitForSelector('.sello', { state: 'detached' });
  await w.click('#fab'); await w.click('#hoja .tabs button[data-t=ingreso]'); await w.fill('#hoja input[name=valor]', '1000000');
  await w.locator('#hoja label.chip', { hasText: 'Bancolombia' }).click(); await w.check('#hoja input[name=nueva]'); await w.click('#hoja form button.btn:not(.sec)');
  await w.waitForSelector('.confeti'); assert.match(await w.textContent('#hoja .creditos'), /CAPÍTULO REDONDO/);
  // si fue sin querer, se deshace desde ahí mismo y el ingreso se queda
  const periodos = await w.evaluate(() => document.querySelectorAll('#hoja [data-a=deshacer-periodo]').length);
  assert.equal(periodos, 1);
  if (SHOTS) { await w.waitForTimeout(1500); await w.screenshot({ path: SHOTS + '/15-capitulo.png' }); }
  await w.click('#hoja .cerrar');
  await w.goto(URL + '#ajustes'); await w.click('[data-a=ver-reposo]'); await w.waitForTimeout(1500);
  if (SHOTS) await w.screenshot({ path: SHOTS + '/12-fuera-del-aire.png' });
  await w.click('.reposo');
  await w.click('[data-anim]'); await w.waitForTimeout(300);
  await w.goto(URL + '#inicio'); await w.reload(); await w.waitForSelector('#libre');
  assert.equal(await w.locator('.encendido').count(), 0, 'con las animaciones apagadas no hay encendido');
  await ctx2.close();
  assert.deepEqual(errores, []);
  await b.close();
  console.log('Prueba de punta a punta: todo cuadra.');
})().catch((e) => { console.error(e); process.exit(1); });
