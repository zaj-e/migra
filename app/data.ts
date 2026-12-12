// All public data is bundled at build time. Nothing is fetched at run time.
import placesDoc from '../data/places.json';
import criteriaDoc from '../data/criteria.json';
import metricsDoc from '../data/metrics.json';
import personTypesDoc from '../data/person-types.json';
import type { Criterion, DataPoint, Metric, Place, Rule } from '../engine/types';

const pointFiles = import.meta.glob('../data/points/*.json', { eager: true, import: 'default' }) as Record<string, { datapoints: DataPoint[] }>;
const ruleFiles = import.meta.glob('../data/rules/*.json', { eager: true, import: 'default' }) as Record<string, { rules: Rule[] }>;

export const places = placesDoc.places as Place[];
export const criteria = criteriaDoc.criteria as Criterion[];
export const metrics = metricsDoc.metrics as Metric[];
export const dataPoints: DataPoint[] = Object.values(pointFiles).flatMap((f) => f.datapoints);
export const rules: Rule[] = Object.values(ruleFiles).flatMap((f) => f.rules);
export const personTypes = personTypesDoc.person_types as { id: string; label: string }[];
