import { describe, expect, test } from 'bun:test';
import { hashFor, sectionFromHash, stepSection } from '@robis/web/features/home/home-section.ts';

describe('the home sections in the address', () => {
  test('#workspaces opens the workspaces, anything else Today', () => {
    expect(sectionFromHash('#workspaces')).toBe('workspaces');
    expect(sectionFromHash('#Workspaces')).toBe('workspaces');
    expect(sectionFromHash('')).toBe('today');
    expect(sectionFromHash('#elsewhere')).toBe('today');
  });

  test('Today is the bare page; the workspaces have their hash', () => {
    expect(hashFor('today')).toBe('');
    expect(hashFor('workspaces')).toBe('#workspaces');
    expect(sectionFromHash(hashFor('workspaces'))).toBe('workspaces');
  });

  test('arrow keys move round the ends; Home and End jump; other keys do nothing', () => {
    expect(stepSection('today', 'ArrowRight')).toBe('workspaces');
    expect(stepSection('workspaces', 'ArrowRight')).toBe('today');
    expect(stepSection('today', 'ArrowLeft')).toBe('workspaces');
    expect(stepSection('workspaces', 'Home')).toBe('today');
    expect(stepSection('today', 'End')).toBe('workspaces');
    expect(stepSection('today', 'Enter')).toBeNull();
  });
});
