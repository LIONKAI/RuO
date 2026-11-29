import { describe, expect, it } from 'vitest';
import { customersDueOn, fitsCapacity, normalizePhone, phonesMatch, weekdayOfDate, weekdaysSummary } from '../recurrence';

describe('weekdayOfDate', () => {
    it('domingo conocido: 2026-11-29', () => {
        expect(weekdayOfDate('2026-11-29')).toBe(0);
    });

    it('lunes conocido: 2026-11-30', () => {
        expect(weekdayOfDate('2026-11-30')).toBe(1);
    });

    it('sábado conocido: 2026-11-28', () => {
        expect(weekdayOfDate('2026-11-28')).toBe(6);
    });

    it('no depende de la zona horaria del servidor', () => {
        // El 29 es domingo en cualquier parte: la fecha civil manda.
        expect(weekdayOfDate('2026-11-29')).toBe(new Date('2026-11-29T12:00:00Z').getUTCDay());
    });
});

describe('customersDueOn', () => {
    const base = { active: true, weekdays: [1, 3, 5] }; // lun, mié, vie

    it('incluye al cliente en un día de su recurrencia', () => {
        expect(customersDueOn([base], '2026-11-30')).toHaveLength(1); // lunes
    });

    it('excluye al cliente fuera de sus días', () => {
        expect(customersDueOn([base], '2026-11-29')).toHaveLength(0); // domingo
    });

    it('excluye inactivos aunque el día coincida', () => {
        expect(customersDueOn([{ ...base, active: false }], '2026-11-30')).toHaveLength(0);
    });

    it('sin weekdays nunca tiene recurrencia', () => {
        expect(customersDueOn([{ active: true, weekdays: [] }], '2026-11-30')).toHaveLength(0);
    });
});

describe('normalizePhone / phonesMatch', () => {
    it('limpia espacios, guiones y signos', () => {
        expect(normalizePhone('+591 700-12-345')).toBe('59170012345');
        expect(normalizePhone('')).toBe('');
        expect(normalizePhone(null)).toBe('');
    });

    it('coincide móvil con y sin prefijo 591', () => {
        expect(phonesMatch('70012345', '+591 70012345')).toBe(true);
        expect(phonesMatch('59170012345', '70012345')).toBe(true);
    });

    it('coinciden formatos con espacios y guiones', () => {
        expect(phonesMatch('700 12 345', '700-12345')).toBe(true);
    });

    it('no confunde números distintos', () => {
        expect(phonesMatch('70012345', '70099999')).toBe(false);
    });

    it('sin número o muy corto no hay match', () => {
        expect(phonesMatch(null, '70012345')).toBe(false);
        expect(phonesMatch('123', '70012345')).toBe(false);
        expect(phonesMatch('', '')).toBe(false);
    });
});

describe('fitsCapacity', () => {
    it('sin capacidad definida todo cabe', () => {
        expect(fitsCapacity(null, 999, 999)).toBe(true);
    });

    it('cabe justo en el límite', () => {
        expect(fitsCapacity(10, 7, 3)).toBe(true);
    });

    it('rechaza cuando se pasa aunque sea por uno', () => {
        expect(fitsCapacity(10, 7, 4)).toBe(false);
    });

    it('rechaza cuando ya está lleno', () => {
        expect(fitsCapacity(10, 10, 1)).toBe(false);
    });
});

describe('weekdaysSummary', () => {
    it('vacío es sin recurrencia', () => {
        expect(weekdaysSummary([])).toBe('Sin recurrencia');
    });

    it('ordena y abrevia los días', () => {
        expect(weekdaysSummary([5, 1, 3])).toBe('Lun · Mié · Vie');
    });
});
