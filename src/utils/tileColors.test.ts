// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { getTileStyle } from './tileColors';

describe('Tile Colors & Styling', () => {
  it('returns specific colors for required tiles', () => {
    // Light mode checks
    const tile2 = getTileStyle(2, false);
    expect(tile2.background).toBe('#eee4da');
    expect(tile2.color).toBe('#776e65');

    const tile4 = getTileStyle(4, false);
    expect(tile4.background).toBe('#ede0c8');

    const tile8 = getTileStyle(8, false);
    expect(tile8.background).toBe('#f2b179');
    expect(tile8.color).toBe('#ffffff');

    const tile16 = getTileStyle(16, false);
    expect(tile16.background).toBe('#f59563');
    expect(tile16.color).toBe('#ffffff');

    const tile32 = getTileStyle(32, false);
    expect(tile32.background).toBe('#f67c5f');
    expect(tile32.color).toBe('#ffffff');

    const tile64 = getTileStyle(64, false);
    expect(tile64.background).toBe('#f65e3b');
    expect(tile64.color).toBe('#ffffff');

    const tile128 = getTileStyle(128, false);
    expect(tile128.background).toBe('#edcf72');
    expect(tile128.color).toBe('#ffffff');

    const tile256 = getTileStyle(256, false);
    expect(tile256.background).toBe('#edcc61');
    expect(tile256.color).toBe('#ffffff');

    const tile512 = getTileStyle(512, false);
    expect(tile512.background).toBe('#edc850');
    expect(tile512.color).toBe('#ffffff');

    const tile1024 = getTileStyle(1024, false);
    expect(tile1024.background).toBe('#edc53f');
    expect(tile1024.color).toBe('#ffffff');

    const tile2048 = getTileStyle(2048, false);
    expect(tile2048.background).toContain('linear-gradient');
    expect(tile2048.color).toBe('#ffffff');
    expect(tile2048.isGoldenGlow).toBe(true);
    expect(tile2048.boxShadow).toBeDefined();

    // Higher numbers
    const tile4096 = getTileStyle(4096, false);
    expect(tile4096.background).toContain('#7c3aed');

    const tile8192 = getTileStyle(8192, false);
    expect(tile8192.background).toContain('#0284c7');
  });

  it('adjusts font size for multi-digit tiles so text does not overflow', () => {
    const singleDigit = getTileStyle(2, false);
    expect(singleDigit.fontSize).toContain('text-4xl');

    const threeDigit = getTileStyle(128, false);
    expect(threeDigit.fontSize).toContain('text-3xl');

    const fourDigit = getTileStyle(2048, false);
    expect(fourDigit.fontSize).toContain('text-2xl');

    const fiveDigit = getTileStyle(16384, false);
    expect(fiveDigit.fontSize).toContain('text-xl');
  });

  it('provides dark mode styling with higher contrast and glow', () => {
    const darkTile2 = getTileStyle(2, true);
    expect(darkTile2.color).toBe('#f8fafc');
    expect(darkTile2.background).toBe('#334155');

    expect(getTileStyle(8, true).background).toBe('#d97706');
    expect(getTileStyle(16, true).background).toBe('#ea580c');
    expect(getTileStyle(128, true).background).toBe('#eab308');
    expect(getTileStyle(256, true).background).toBe('#ca8a04');

    for (const val of [8, 16, 32, 64, 128, 256, 512, 1024, 2048]) {
      expect(getTileStyle(val, true).color).toBe('#ffffff');
    }

    const darkTile2048 = getTileStyle(2048, true);
    expect(darkTile2048.isGoldenGlow).toBe(true);
  });

  it('scales font sizes down appropriately for 6x6 grid', () => {
    const sixSingle = getTileStyle(2, false, 6);
    expect(sixSingle.fontSize).toContain('text-xl');

    const sixFourDigit = getTileStyle(2048, false, 6);
    expect(sixFourDigit.fontSize).toContain('text-sm');

    const sixFiveDigit = getTileStyle(16384, false, 6);
    expect(sixFiveDigit.fontSize).toContain('text-[11px]');

    const sixSixDigit = getTileStyle(131072, false, 6);
    expect(sixSixDigit.fontSize).toContain('text-[10px]');

    const sixSevenDigit = getTileStyle(1048576, false, 6);
    expect(sixSevenDigit.fontSize).toContain('text-[8px]');
  });

  it('assigns distinct colors for every block after 8192', () => {
    const highBlocks = [
      4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576, 2097152, 4194304,
      8388608, 16777216, 33554432, 67108864, 134217728,
    ];

    const backgrounds = highBlocks.map((val) => getTileStyle(val, false).background);
    expect(new Set(backgrounds).size).toBe(highBlocks.length);

    const fourSixDigit = getTileStyle(131072, false, 4);
    expect(fourSixDigit.fontSize).toContain('text-lg');

    const fourSevenDigit = getTileStyle(1048576, false, 4);
    expect(fourSevenDigit.fontSize).toContain('text-sm');
  });
});
