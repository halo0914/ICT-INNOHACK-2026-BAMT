import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { addDays, koreaDate, simulateDispatch } from '../server/schedule.mjs';

export function dispatchResearchExample(catalog, now) {
  const hubs = catalog.areas.filter(area => area.eligible && Array.isArray(area.coordinate) && area.coordinate.length === 2);
  if (!hubs.length) throw new Error('공공 좌표가 있는 서비스 권역이 필요해요.');
  const workDay = addDays(koreaDate(now), 1);
  const orders = hubs.flatMap((area, index) => [0, 1, 2].map(step => ({
    id: area.id + '-' + (step + 1), coordinate: [area.coordinate[0] + 0.006 * step, area.coordinate[1] + 0.004 * step],
    receiveAt: new Date(Date.parse(workDay + 'T07:00:00+09:00') + (index * 10 + step * 8) * 60000).toISOString()
  })));
  const origin = [hubs[0].coordinate[0] + 0.02, hubs[0].coordinate[1] - 0.025];
  return { ...simulateDispatch({ origin, orders }), origin,
    demands: hubs.map(area => ({ areaId: area.id, name: area.name, count: 3, receiveWindow: area.window })) };
}

// Offline, synthetic straight-line comparison only.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const catalog = JSON.parse(await readFile(new URL('../data/regions.json', import.meta.url), 'utf8'));
  console.log(JSON.stringify(dispatchResearchExample(catalog, Date.parse('2026-11-28T00:00:00+09:00')), null, 2));
}
