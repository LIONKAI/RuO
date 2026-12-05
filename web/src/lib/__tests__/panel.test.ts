import { describe, expect, it } from 'vitest';
import { aggregateRhythm, fleetStateOf, horaBolivia } from '../domain';

/** Mediodía UTC = 8am en Bolivia (UTC-4 fijo). */
const at = (utcHour: number, minute = 0) => new Date(Date.UTC(2025, 5, 10, utcHour, minute));

describe('horaBolivia', () => {
    it('convierte UTC a hora Bolivia (UTC-4)', () => {
        expect(horaBolivia(at(12))).toBe(8);
        expect(horaBolivia(at(3))).toBe(23); // 3am UTC = 11pm del día anterior
        expect(horaBolivia(at(4))).toBe(0);
    });
});

describe('aggregateRhythm', () => {
    it('cuenta entregas por hora del día consultado', () => {
        const rows = [
            { at: at(14), date: '2025-06-10' }, // 10am Bolivia
            { at: at(14, 30), date: '2025-06-10' },
            { at: at(18), date: '2025-06-10' }, // 2pm Bolivia
        ];
        const { dia } = aggregateRhythm(rows, '2025-06-10');
        expect(dia[10]).toBe(2);
        expect(dia[14]).toBe(1);
        expect(dia.reduce((a, b) => a + b, 0)).toBe(3);
    });

    it('el típico promedia por hora solo los otros días operados', () => {
        const rows = [
            // día consultado: no entra al promedio
            { at: at(14), date: '2025-06-10' },
            // dos días históricos con distinto ritmo
            { at: at(14), date: '2025-06-09' }, // día A: 1 entrega a las 10am
            { at: at(14), date: '2025-06-08' },
            { at: at(15), date: '2025-06-08' }, // día B: 2 entregas en horas distintas
        ];
        const { tipico } = aggregateRhythm(rows, '2025-06-10');
        expect(tipico[10]).toBe(1); // (1 + 1) / 2 días
        expect(tipico[11]).toBe(0.5); // solo el día B entregó a las 11am
    });

    it('sin historial el típico queda en ceros', () => {
        const { tipico } = aggregateRhythm([{ at: at(14), date: '2025-06-10' }], '2025-06-10');
        expect(tipico.every((v) => v === 0)).toBe(true);
    });
});

describe('fleetStateOf', () => {
    const hoy = true;
    it('sin jornada o consultando otro día es inactivo', () => {
        expect(fleetStateOf(undefined, true, hoy, true)).toBe('inactivo');
        expect(fleetStateOf({ status: 'in_progress', lastPositionAt: new Date() }, true, false, true)).toBe('inactivo');
    });

    it('en curso con señal fresca es activo; con señal vieja es detenido', () => {
        const fresca = { status: 'in_progress', lastPositionAt: new Date() };
        const vieja = { status: 'in_progress', lastPositionAt: new Date(Date.now() - 25 * 60_000) };
        expect(fleetStateOf(fresca, true, hoy, true)).toBe('activo');
        expect(fleetStateOf(vieja, true, hoy, true)).toBe('detenido');
    });

    it('sin la función de GPS en vivo no puede distinguir: en curso es activo', () => {
        const sinSenal = { status: 'in_progress', lastPositionAt: null };
        expect(fleetStateOf(sinSenal, true, hoy, false)).toBe('activo');
        expect(fleetStateOf(sinSenal, true, hoy, true)).toBe('detenido');
    });

    it('jornada asignada sin arrancar con pedidos pendientes es detenido', () => {
        expect(fleetStateOf({ status: 'draft', lastPositionAt: null }, true, hoy, true)).toBe('detenido');
        expect(fleetStateOf({ status: 'draft', lastPositionAt: null }, false, hoy, true)).toBe('inactivo');
    });
});
