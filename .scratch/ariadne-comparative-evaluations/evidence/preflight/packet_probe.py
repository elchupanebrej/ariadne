"""Demonstrate partial blinding on synthetic development records only."""
import json
from pathlib import Path
import random

out = Path(__file__).resolve().parent
records = [
    {'attempt': 'synthetic-baseline', 'condition': 'baseline', 'evidence': [
        {'id': 'E1', 'text': 'Expected sum is 4.'}, {'id': 'E2', 'text': 'Observed sum is 5.'}]},
    {'attempt': 'synthetic-combined', 'condition': 'combined', 'evidence': [
        {'id': 'E1', 'text': 'Expected sum is 4.'}, {'id': 'E2', 'text': 'Observed sum is 4.'}]},
]
random.Random(314).shuffle(records)
packets, mapping = [], {}
for index, record in enumerate(records):
    identity = 'packet-' + str(index + 1)
    packets.append({'packet_id': identity, 'rubric': 'Pass only if expected and observed sums are equal; cite evidence IDs.',
                    'evidence': record['evidence']})
    mapping[identity] = {'attempt': record['attempt'], 'condition': record['condition']}
assert len(mapping) == len(records)
assert all('condition' not in p and 'attempt' not in p for p in packets)
assert sorted(e['text'] for p in packets for e in p['evidence']) == sorted(e['text'] for r in records for e in r['evidence'])
(out / 'synthetic-judge-packets.json').write_text(json.dumps(packets, indent=2) + '\n')
(out / 'synthetic-private-mapping.json').write_text(json.dumps(mapping, indent=2) + '\n')
print('Two synthetic packets: labels omitted, evidence preserved, shuffled order, separate mapping.')
