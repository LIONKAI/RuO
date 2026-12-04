import { describe, expect, it } from 'vitest';
import { FEATURES, resolveFeatures, type FeatureKey } from '../../features';

const keys = Object.keys(FEATURES) as FeatureKey[];

describe('resolveFeatures', () => {
    it('jsonb vacío o nulo habilita todas las funciones (retrocompatible)', () => {
        for (const raw of [undefined, null, {}]) {
            const f = resolveFeatures(raw);
            for (const k of keys) expect(f[k]).toBe(true);
        }
    });

    it('solo un false explícito apaga la función', () => {
        const f = resolveFeatures({ recurring: false, liveGps: false });
        expect(f.recurring).toBe(false);
        expect(f.liveGps).toBe(false);
        expect(f.collections).toBe(true);
        expect(f.reassignment).toBe(true);
    });

    it('claves desconocidas se ignoran y true explícito mantiene encendido', () => {
        const f = resolveFeatures({ otra: false, whatsapp: true } as Record<string, boolean>);
        expect(f.whatsapp).toBe(true);
        expect('otra' in f).toBe(false);
        expect(keys).toEqual(Object.keys(f));
    });
});
