/**
 * The book of business that already exists in the simulated policy administration system.
 *
 * A few records belong to insureds who are submitting again. Others have similar
 * names or unrelated businesses, so that a lookup has something to get wrong.
 */
import type { PolicyRecord } from '../shared/domain';

type Existing = Pick<PolicyRecord, 'recordId' | 'kind' | 'insured' | 'address' | 'status' | 'createdAt'> & Partial<PolicyRecord>;

const PROPERTY_AND_LIABILITY = ['Commercial property', 'General liability'];

const existing = (record: Existing): PolicyRecord => ({
  lines: PROPERTY_AND_LIABILITY,
  effectiveDate: null,
  expirationDate: null,
  premium: null,
  notes: '',
  source: 'existing',
  submissionId: null,
  ...record,
});

export const EXISTING_POLICY_RECORDS: PolicyRecord[] = [
  // Insureds with a submission in the inbox
  existing({
    recordId: 'PAS-7300118', kind: 'submission', insured: 'Delmar Print Works LLC', address: '1875 Miami Bend Rd, Dayton, OH 45404', status: 'Quoted, not bound',
    effectiveDate: '2024-03-01', expirationDate: '2025-03-01', notes: 'Quoted for 2024 through Halden Brokerage. Insured stayed with Harrowgate on price.', createdAt: '2024-01-17T15:20:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300241', kind: 'policy', insured: 'Kessler Machine Shop Inc', address: '1420 Osage Crossing, Wichita, KS 67213', status: 'Expired', lines: ['General liability'],
    effectiveDate: '2019-03-15', expirationDate: '2021-03-15', premium: 18_450, notes: 'Operations on file: machining of agricultural and industrial parts. Not renewed at the request of the insured.', createdAt: '2019-02-20T14:05:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300307', kind: 'submission', insured: 'Benning Hotels Group LLC', address: '410 Haywood Exchange, Greenville, SC 29607', status: 'Declined',
    effectiveDate: '2023-04-01', expirationDate: '2024-04-01', notes: 'Declined in 2023. Charleston property was under renovation and values could not be confirmed.', createdAt: '2023-02-08T16:41:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300352', kind: 'policy', insured: 'Lakefront Self Storage LLC', address: '2210 Peninsula Point Dr, Erie, PA 16505', status: 'Expired', lines: ['Commercial property'],
    effectiveDate: '2018-04-01', expirationDate: '2020-04-01', premium: 21_900, notes: 'Erie site only. No losses while on risk.', createdAt: '2018-03-12T13:30:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300419', kind: 'client', insured: 'White Birch Lodge and Resort Inc', address: '77 Intervale Notch Road, North Conway, NH 03860', status: 'Prospect', lines: [],
    notes: 'Broker of record: Harbor & Quill Insurance Brokers.', createdAt: '2025-06-03T18:12:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300466', kind: 'policy', insured: 'Rosewood Label Company Inc', address: '4025 Gratiot Press Street, St. Louis, MO 63110', status: 'Expired', lines: ['General liability'],
    effectiveDate: '2020-02-01', expirationDate: '2022-02-01', premium: 26_300, notes: 'Moved to a package policy with another carrier.', createdAt: '2020-01-09T15:48:00.000Z',
  }),

  // Similar names, different businesses
  existing({
    recordId: 'PAS-7300353', kind: 'client', insured: 'Lakefront Marina Holdings, Inc.', address: '2 Bayfront Parkway, Erie, PA 16507', status: 'Prospect', lines: [],
    notes: 'Marina and boat storage. No connection with Lakefront Self Storage.', createdAt: '2022-05-24T17:02:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300508', kind: 'policy', insured: 'Kessler & Boyd Tool and Die, Inc.', address: '308 Millrace Street, Rockford, IL 61104', status: 'In force',
    effectiveDate: '2026-07-01', expirationDate: '2027-07-01', premium: 64_200, notes: 'No aircraft or automotive safety parts.', createdAt: '2021-06-11T14:27:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300533', kind: 'policy', insured: 'Ridgeway Family Dental, P.C.', address: '1405 McHenry Avenue, Modesto, CA 95350', status: 'In force',
    effectiveDate: '2026-09-01', expirationDate: '2027-09-01', premium: 11_750, createdAt: '2022-08-19T16:35:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300561', kind: 'policy', insured: 'Harrow Lane Millwork, LLC', address: '19 Depot Street, Asheville, NC 28801', status: 'In force',
    effectiveDate: '2026-05-15', expirationDate: '2027-05-15', premium: 58_900, notes: 'Dust collection inspected in April 2026.', createdAt: '2023-04-27T13:54:00.000Z',
  }),

  // Unrelated clients
  existing({
    recordId: 'PAS-7300587', kind: 'policy', insured: 'Crown Point Bakeries, Inc.', address: '2600 Lexington Avenue, Buffalo, NY 14215', status: 'In force',
    effectiveDate: '2026-03-01', expirationDate: '2027-03-01', premium: 72_600, createdAt: '2020-02-04T15:10:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300602', kind: 'policy', insured: 'Sable Creek Office Park, LP', address: '7100 Sable Creek Drive, Akron, OH 44313', status: 'In force', lines: ['Commercial property', 'General liability', 'Equipment breakdown'],
    effectiveDate: '2026-10-01', expirationDate: '2027-10-01', premium: 94_100, createdAt: '2019-09-16T14:44:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300629', kind: 'policy', insured: 'Tidewater Dry Goods Company', address: '512 Granby Street, Norfolk, VA 23510', status: 'In force',
    effectiveDate: '2026-06-01', expirationDate: '2027-06-01', premium: 43_800, notes: 'Wind deductible 2 percent.', createdAt: '2021-05-06T18:20:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300644', kind: 'policy', insured: 'Juniper Falls Senior Living, LLC', address: '88 Falls Terrace, Spokane, WA 99201', status: 'Cancelled',
    effectiveDate: '2025-01-15', expirationDate: '2026-01-15', premium: 128_500, notes: 'Cancelled at the request of the insured after a change of ownership.', createdAt: '2024-12-02T19:05:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300671', kind: 'policy', insured: 'Brightwater Printing & Mail, Inc.', address: '3300 Kilgore Road, Kalamazoo, MI 49001', status: 'In force',
    effectiveDate: '2026-04-01', expirationDate: '2027-04-01', premium: 57_300, createdAt: '2022-03-08T15:31:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300695', kind: 'policy', insured: 'Hollis Creek Nurseries, Inc.', address: '4400 Hollis Creek Road, Salem, OR 97301', status: 'Expired',
    effectiveDate: '2024-08-01', expirationDate: '2025-08-01', premium: 36_400, createdAt: '2023-07-13T17:49:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300718', kind: 'client', insured: 'Vantage Point Climbing Gyms, LLC', address: '925 Champa Street, Denver, CO 80204', status: 'Prospect', lines: [],
    notes: 'Outside the class list. Do not solicit.', createdAt: '2025-10-22T16:16:00.000Z',
  }),
  existing({
    recordId: 'PAS-7300730', kind: 'policy', insured: 'Old Colony Paper Converting Co.', address: '61 Lowell Mill Road, Lowell, MA 01852', status: 'In force',
    effectiveDate: '2026-11-15', expirationDate: '2027-11-15', premium: 88_900, notes: 'Fully sprinklered. Hot work permits audited in 2026.', createdAt: '2020-10-29T14:58:00.000Z',
  }),
];
