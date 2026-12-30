/** Fictional brokerages and the people who write from them. Email addresses use the reserved .example domain. */
import type { Scenario } from '../types';

export const BROKERS = {
  bramwellOake: { company: 'Bramwell & Oake Insurance', contact: 'Tessa Lindahl', email: 'tessa.lindahl@bramwelloake.example', city: 'Minneapolis, MN' },
  caddoCreek: { company: 'Caddo Creek Insurance Partners', contact: 'Whitney Sayles', email: 'wsayles@caddocreek.example', city: 'Dallas, TX' },
  crestline: { company: 'Crestline Risk Partners', contact: 'Graham Tillery', email: 'graham.tillery@crestlinerisk.example', city: 'Charlotte, NC' },
  crestlineNewBusiness: { company: 'Crestline Risk Partners', contact: 'Nadia Brandt', email: 'nadia.brandt@crestlinerisk.example', city: 'Charlotte, NC' },
  fenwick: { company: 'Fenwick Insurance Group', contact: 'Joel Amundson', email: 'jamundson@fenwickgroup.example', city: 'Wichita, KS' },
  greatLakes: { company: 'Great Lakes Assurance Brokers', contact: 'Patricia Kowalczyk', email: 'pkowalczyk@greatlakesassurance.example', city: 'Cleveland, OH' },
  halden: { company: 'Halden Brokerage', contact: 'Dana Whitlock', email: 'dana.whitlock@haldenbrokerage.example', city: 'Columbus, OH' },
  harborQuill: { company: 'Harbor & Quill Insurance Brokers', contact: 'Eleanor Pryce', email: 'epryce@harborquill.example', city: 'Boston, MA' },
  kestrelBasin: { company: 'Kestrel Basin Insurance', contact: 'Wade Hollister', email: 'wade@kestrelbasin.example', city: 'Boise, ID' },
  larkspurDunn: { company: 'Larkspur & Dunn Insurance', contact: 'Colleen Dunn', email: 'colleen@larkspurdunn.example', city: 'Billings, MT' },
  lindgren: { company: 'Lindgren Commercial Insurance', contact: 'Erik Lindgren', email: 'erik@lindgrencommercial.example', city: 'Sacramento, CA' },
  nutmeg: { company: 'Nutmeg Commercial Brokers', contact: 'Steve Marchetti', email: 'smarchetti@nutmegbrokers.example', city: 'Hartford, CT' },
  ocotillo: { company: 'Ocotillo Risk Advisors', contact: 'Ramon Escalante', email: 'ramon.escalante@ocotillorisk.example', city: 'Phoenix, AZ' },
  pelicanRow: { company: 'Pelican Row Insurance Group', contact: 'Andre Thibodeaux', email: 'andre.thibodeaux@pelicanrow.example', city: 'New Orleans, LA' },
  penroseLyle: { company: 'Penrose Lyle Associates', contact: 'Cynthia Marsh', email: 'cmarsh@penroselyle.example', city: 'Baltimore, MD' },
  pikeAlder: { company: 'Pike & Alder Insurance Services', contact: 'Marisol Vega', email: 'marisol.vega@pikealder.example', city: 'Chicago, IL' },
  sandhill: { company: 'Sandhill Commercial Agency', contact: 'Doug Vrbka', email: 'doug@sandhillcommercial.example', city: 'Omaha, NE' },
  summitRidge: { company: 'Summit Ridge Insurance', contact: 'Renee Stallworth', email: 'renee.stallworth@summitridgeins.example', city: 'Louisville, KY' },
  ternHarbor: { company: 'Tern Harbor Risk Advisors', contact: 'Ruth Abernathy', email: 'ruth.abernathy@ternharbor.example', city: 'Tampa, FL' },
} satisfies Record<string, Scenario['broker']>;
