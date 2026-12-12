import type { AcademyCourse } from './types'

/**
 * SWK Academy core curriculum. Written for SWK Properties advisors in Dubai.
 * Rules change: every lesson that quotes a fee, ratio or law tells the advisor to confirm the current
 * figure with DLD, RERA or the bank before advising a client.
 */
export const CORE_COURSES: AcademyCourse[] = [
  {
    id: 'foundations',
    title: 'Dubai Real Estate Foundations',
    track: 'Foundations',
    level: 'Beginner',
    tagline: 'How the Dubai market works, who regulates it and where SWK fits in.',
    description:
      'The first course every SWK advisor completes. It explains the authorities, the main property types, freehold and leasehold areas, and the journey of a deal from enquiry to title deed.',
    color: '#144272',
    lessons: [
      {
        id: 'foundations-1',
        title: 'The authorities: DLD, RERA and who does what',
        minutes: 12,
        summary: 'Know which body registers, licenses and regulates, so you send clients to the right place and never guess.',
        sections: [
          {
            heading: 'Dubai Land Department (DLD)',
            paragraphs: [
              'The Dubai Land Department registers every sale, mortgage and off-plan purchase in the emirate and issues title deeds. When a client asks "is my property registered?", the answer lives with DLD.',
              'Transfers are completed at a Registration Trustee office, which is a licensed office working on behalf of DLD. Fees are paid there on the day of transfer.',
            ],
            points: ['Title deeds and Oqood (off-plan registration)', 'Mortgage registration', 'Transfer fees', 'Open transaction data used for market research'],
          },
          {
            heading: 'Real Estate Regulatory Agency (RERA)',
            paragraphs: [
              'RERA is the regulatory arm of DLD. It licenses brokerage offices and individual brokers, approves developer projects and escrow accounts, publishes the Rental Index and issues advertising permits (Trakheesi).',
              'Every SWK advisor who shows or markets property must hold an active broker card (BRN) linked to SWK Properties. Working without one is a serious violation for you and for the company.',
            ],
          },
          {
            heading: 'Other bodies you will meet',
            paragraphs: ['A deal touches several organisations. Knowing them by name builds trust with clients.'],
            points: [
              'Ejari: the system that registers tenancy contracts.',
              'Developers: issue NOCs before a resale transfer can happen.',
              'Banks: mortgage approval, valuation and the manager\'s cheques used on transfer day.',
              'Rental Dispute Settlement Centre: handles landlord and tenant disputes.',
              'DEWA: electricity and water connection and transfer.',
            ],
          },
        ],
        keyTakeaways: [
          'DLD registers; RERA regulates and licenses.',
          'Never market property without your broker card and a Trakheesi permit.',
          'Point clients to official sources (DLD, RERA) when rules are questioned.',
        ],
        practice: {
          title: 'When a client asks "who protects me?"',
          lines: [
            '"Every step of your purchase is registered with the Dubai Land Department, and SWK Properties is licensed by RERA under ORN 51517. I will share my broker card and the permit for this listing so you can check them yourself."',
          ],
        },
        quiz: [
          { q: 'Which body issues title deeds in Dubai?', options: ['RERA', 'Dubai Land Department', 'DEWA', 'The developer'], answer: 1, why: 'DLD registers ownership and issues title deeds.' },
          { q: 'What must you hold before showing or advertising a property?', options: ['A trade licence only', 'An active RERA broker card linked to SWK', 'A driving licence', 'Nothing if the owner agrees'], answer: 1, why: 'Brokers need an active BRN card through a licensed office.' },
          { q: 'Where are tenancy contracts registered?', options: ['Ejari', 'Oqood', 'Trakheesi', 'goAML'], answer: 0, why: 'Ejari is the tenancy registration system.' },
        ],
      },
      {
        id: 'foundations-2',
        title: 'Property types, freehold areas and ownership',
        minutes: 10,
        summary: 'Apartments, villas, townhouses, off-plan and ready units, and who may own them.',
        sections: [
          {
            heading: 'Freehold and leasehold',
            paragraphs: [
              'Foreign nationals can buy freehold property in designated areas such as Dubai Marina, Downtown Dubai, Palm Jumeirah, Business Bay, JVC and Dubai Hills Estate. Freehold means full ownership of the unit with a title deed in the buyer\'s name.',
              'Outside freehold areas, ownership may be limited to UAE and GCC nationals, or offered on long leasehold terms. Always confirm the status of a specific plot or building with DLD before advising.',
            ],
          },
          {
            heading: 'Ready versus off-plan',
            paragraphs: [
              'A ready (secondary) unit is complete and already has a title deed. An off-plan unit is bought from the developer before completion and is registered on an interim register called Oqood until handover.',
              'Off-plan buyers pay in instalments into a project escrow account. Ready buyers usually pay a deposit at Form F stage and the balance on transfer day.',
            ],
          },
          {
            heading: 'Common unit types',
            paragraphs: ['Use the exact words clients see on portals.'],
            points: ['Studio, 1 to 5+ bedroom apartments', 'Duplex and penthouse', 'Townhouse (attached, own entrance)', 'Villa (detached, own plot)', 'Commercial: office, retail, warehouse', 'Plot of land'],
          },
        ],
        keyTakeaways: ['Freehold areas are open to all nationalities.', 'Off-plan is on Oqood until handover; ready units have a title deed.', 'Confirm the ownership status of a building before you promise anything.'],
        quiz: [
          { q: 'What register holds off-plan purchases before handover?', options: ['Ejari', 'Oqood', 'Trakheesi', 'Makani'], answer: 1, why: 'Oqood is the interim register for off-plan units.' },
          { q: 'Where do off-plan instalments go?', options: ['The agent\'s account', 'The developer\'s general account', 'The project escrow account', 'Cash to the sales office'], answer: 2, why: 'Off-plan payments must go into the project escrow account.' },
          { q: 'Can a foreign national buy freehold in Dubai Marina?', options: ['Yes', 'No', 'Only with a sponsor', 'Only GCC nationals'], answer: 0, why: 'Dubai Marina is a designated freehold area.' },
        ],
      },
      {
        id: 'foundations-3',
        title: 'The life of a deal: the SWK 12-step pipeline',
        minutes: 14,
        summary: 'From inventory to client care: the steps every SWK deal follows and what must be true before moving on.',
        sections: [
          {
            heading: 'Why we use one pipeline',
            paragraphs: [
              'Every deal in SWK OS moves through the same twelve steps. When everyone uses the same steps, management can see where deals get stuck and help you close them.',
              'Each step has an exit gate: the proof that the step is done. Do not move a deal forward until its gate is met.',
            ],
          },
          {
            heading: 'The twelve steps',
            paragraphs: ['Learn them in order.'],
            points: [
              '1 Inventory & mandate: unit verified, Form A or developer allocation in place.',
              '2 Marketing & portals: live listing with a Trakheesi permit.',
              '3 Lead & qualification: budget, area, timeline and cash or mortgage known.',
              '4 Viewing: viewing done and client feedback logged.',
              '5 Offer & negotiation: price and terms agreed in writing.',
              '6 Form F / SPA: MOU or sale agreement signed, deposit received correctly.',
              '7 Mortgage & valuation: bank approval and valuation (if financed).',
              '8 Developer NOC: NOC issued for the transfer.',
              '9 DLD transfer: transfer completed at the trustee office.',
              '10 Handover: keys, access cards and utilities handed over.',
              '11 Commission: invoice raised, paid into the company account and split.',
              '12 Client care: thank-you, review request and future needs logged.',
            ],
          },
        ],
        keyTakeaways: ['Use the same 12 steps for every deal.', 'Move a deal only when its exit gate is met.', 'Log every step in the Sales Desk so management can help.'],
        practice: { title: 'Daily habit', lines: ['Open Sales Desk each morning, check every deal against its exit gate, and set one next step with a date for each.'] },
        quiz: [
          { q: 'What is an exit gate?', options: ['The office door', 'The proof a step is finished', 'A portal feature', 'A DLD form'], answer: 1, why: 'Each pipeline step has a gate that proves it is complete.' },
          { q: 'Which step comes straight after the signed Form F / SPA?', options: ['Viewing', 'Mortgage & valuation', 'Marketing', 'Client care'], answer: 1, why: 'Step 7 follows the signed agreement.' },
          { q: 'Where do you log your daily deals, viewings and NOCs?', options: ['A personal notebook', 'WhatsApp status', 'The Sales Desk in SWK OS / Inside', 'Nowhere'], answer: 2, why: 'The Sales Desk is the single place for your day.' },
        ],
      },
    ],
  },
  {
    id: 'sales-mastery',
    title: 'SWK Sales Mastery',
    track: 'Sales',
    level: 'Intermediate',
    tagline: 'Prospecting, qualifying, viewings, objections and closing the SWK way.',
    description:
      'A practical sales course built on calls, WhatsApp and viewings. Every lesson ends with scripts you can use on your next call from SWK Inside.',
    color: '#2C74B3',
    lessons: [
      {
        id: 'sales-1',
        title: 'The first five minutes: speed to lead',
        minutes: 10,
        summary: 'Portal leads go cold fast. Respond within five minutes and own the conversation.',
        sections: [
          {
            heading: 'Why speed wins',
            paragraphs: [
              'A buyer who enquires on Bayut or Property Finder usually contacts several agents at once. The first professional voice they hear often becomes their agent.',
              'Your target at SWK: call every new lead within five minutes during working hours, and send a WhatsApp introduction if they do not answer.',
            ],
          },
          {
            heading: 'Structure of the first call',
            paragraphs: ['Keep it short and useful.'],
            points: ['Greet and introduce yourself and SWK Properties', 'Confirm the property they asked about', 'Ask two or three qualifying questions', 'Offer a clear next step: viewing time or options on WhatsApp', 'Log the remark in SWK Inside straight after the call'],
          },
        ],
        keyTakeaways: ['Call within 5 minutes.', 'No answer: send a WhatsApp introduction and try again later.', 'Always end with a booked next step.'],
        practice: {
          title: 'Opening script',
          lines: [
            '"Good afternoon, this is [name] from SWK Properties. You enquired about the two-bedroom in Dubai Marina a few minutes ago. Is now a good time for two quick questions so I can send you the best options?"',
            'If no answer, WhatsApp: "Hello, this is [name] from SWK Properties regarding your enquiry on the Marina two-bedroom. When is a good time to call? I can also send photos and the floor plan here."',
          ],
        },
        quiz: [
          { q: 'What is the SWK response target for a new portal lead?', options: ['Same day', 'Within 5 minutes', 'Within 24 hours', 'Next morning'], answer: 1, why: 'Speed to lead: call within five minutes.' },
          { q: 'The lead does not answer. What next?', options: ['Delete the lead', 'Send a WhatsApp introduction and retry', 'Call ten times in a row', 'Wait a week'], answer: 1, why: 'A short WhatsApp introduction keeps you first in line.' },
          { q: 'What should every first call end with?', options: ['A price discount', 'A booked next step', 'A goodbye', 'A request for referrals'], answer: 1, why: 'Always agree a clear next step.' },
        ],
      },
      {
        id: 'sales-2',
        title: 'Qualifying with BANT-D',
        minutes: 12,
        summary: 'Budget, Authority, Need, Timeline and Docs/Finance: the five things you must know before a viewing.',
        sections: [
          {
            heading: 'The five questions',
            paragraphs: ['A qualified client saves you hours. Ask naturally, not like a form.'],
            points: [
              'Budget: "What price range are you comfortable with?"',
              'Authority: "Who else is involved in the decision?"',
              'Need: "Is this to live in or to invest? What matters most: location, size, view?"',
              'Timeline: "When would you like to move in or complete?"',
              'Docs/Finance: "Is this a cash purchase or with a mortgage? Do you have a pre-approval?"',
            ],
          },
          {
            heading: 'Recording it',
            paragraphs: ['Put the answers in the lead remark straight away. A manager reading your remark should know exactly what the client needs without calling you.'],
          },
        ],
        keyTakeaways: ['Qualify before you book a viewing.', 'Cash or mortgage changes the whole deal timeline.', 'Write the answers in your remark.'],
        practice: { title: 'A remark that helps the team', lines: ['"Connected. Investor, cash, AED 1.8–2.2M, 2BR Marina or JLT, wants rental yield 6%+, decides with brother in London, ready to buy within 6 weeks. Sent 3 options. Viewing Sat 11:00."'] },
        quiz: [
          { q: 'What does the D in BANT-D stand for at SWK?', options: ['Discount', 'Docs/Finance', 'Developer', 'Deadline'], answer: 1, why: 'Docs/Finance: cash, mortgage, pre-approval.' },
          { q: 'Why ask about authority?', options: ['To be polite', 'To know who else decides', 'It is required by law', 'To find a referral'], answer: 1, why: 'Others in the decision must be included early.' },
          { q: 'When should qualification be done?', options: ['After the deal', 'Before booking a viewing', 'Only for cash buyers', 'Never'], answer: 1, why: 'Qualify first; then show the right homes.' },
        ],
      },
      {
        id: 'sales-3',
        title: 'Viewings that convert',
        minutes: 11,
        summary: 'Plan the route, prepare the facts, lead the tour and agree the next step on site.',
        sections: [
          {
            heading: 'Before',
            paragraphs: ['Confirm the time the day before and one hour before. Check access with the owner or building. Prepare service charges, recent sales and rental figures for the building.'],
          },
          {
            heading: 'During',
            paragraphs: ['Arrive 10 minutes early. Start with the best feature. Let the client talk; listen for buying signals such as "where would the sofa go?" or "what are the service charges?"'],
          },
          {
            heading: 'After',
            paragraphs: ['Ask: "On a scale of 1 to 10, how close is this to what you want?" Anything 7 or above, talk about next steps on site. Log the viewing and feedback in the Sales Desk before the next appointment.'],
          },
        ],
        keyTakeaways: ['Confirm twice, arrive early.', 'Know the building numbers.', 'Use the 1–10 question and log feedback straight away.'],
        quiz: [
          { q: 'When should you confirm a viewing?', options: ['Never', 'The day before and 1 hour before', 'Only if the client asks', 'After the viewing'], answer: 1, why: 'Double confirmation cuts no-shows.' },
          { q: 'Which is a buying signal?', options: ['"I am just looking"', '"Where would the sofa go?"', '"I have to leave"', 'Silence'], answer: 1, why: 'Imagining living there is a strong signal.' },
          { q: 'Client scores the unit 8/10. What do you do?', options: ['Leave and call next week', 'Discuss next steps on site', 'Show ten more units', 'Lower the price yourself'], answer: 1, why: 'High scores mean talk about the offer now.' },
        ],
      },
      {
        id: 'sales-4',
        title: 'Handling objections with LAER',
        minutes: 12,
        summary: 'Listen, Acknowledge, Explore, Respond: a calm way to answer price, timing and trust objections.',
        sections: [
          {
            heading: 'The LAER method',
            paragraphs: ['Objections are questions in disguise. Do not argue.'],
            points: ['Listen fully without interrupting', 'Acknowledge: "I understand why that matters."', 'Explore: "What would make it feel right?"', 'Respond with facts: recent sales, rental data, payment plan'],
          },
          {
            heading: 'Common objections',
            paragraphs: ['Prepare answers for these before they happen.'],
            points: ['"The price is too high" → show recent DLD sales in the same building', '"I want to wait for prices to drop" → show supply, rental yield and the cost of waiting', '"I will buy directly from the developer" → explain SWK\'s free service, comparison and after-sales support', '"Send me more options" → narrow down with one qualifying question first'],
          },
        ],
        keyTakeaways: ['Never argue with an objection.', 'Use real DLD data, not opinions.', 'Ask what would make it feel right.'],
        practice: { title: 'Price objection', lines: ['"I understand, it is a big decision. Two similar units in this tower sold for AED 1.92M and 1.98M in the last 60 days according to DLD. Would you like me to put an offer at 1.90M and see how the seller responds?"'] },
        quiz: [
          { q: 'What is the A in LAER?', options: ['Argue', 'Acknowledge', 'Ask for money', 'Agree to discount'], answer: 1, why: 'Acknowledge the concern before responding.' },
          { q: 'Best answer to "the price is too high"?', options: ['"No, it is not"', 'Recent DLD sales in the same building', 'Offer your commission', 'End the call'], answer: 1, why: 'Real transaction data answers price doubts.' },
          { q: 'A client says "send me more options". First step?', options: ['Send 50 listings', 'Ask one qualifying question', 'Ignore it', 'Raise the budget'], answer: 1, why: 'Narrow down before sending more.' },
        ],
      },
      {
        id: 'sales-5',
        title: 'Closing and asking for the business',
        minutes: 9,
        summary: 'Trial closes, assumptive language and getting the offer in writing.',
        sections: [
          {
            heading: 'Trial closes',
            paragraphs: ['Check readiness before the final ask: "If the seller accepts 1.9M, are you ready to sign the MOU this week?"'],
          },
          {
            heading: 'Put it in writing',
            paragraphs: ['Verbal agreements fall apart. Send the written offer the same day, and move to Form F (resale), reservation (off-plan) or tenancy contract (rent) as soon as terms are agreed.'],
          },
        ],
        keyTakeaways: ['Use trial closes to test readiness.', 'Same-day written offers.', 'Move straight to the signed form.'],
        quiz: [
          { q: 'What is a trial close?', options: ['A fake contract', 'A question that tests readiness', 'A discount', 'A viewing'], answer: 1, why: 'It checks if the client is ready to commit.' },
          { q: 'When should a written offer be sent?', options: ['Next week', 'The same day', 'After transfer', 'Never'], answer: 1, why: 'Same-day written offers keep deals alive.' },
          { q: 'Which form records a resale agreement between buyer and seller?', options: ['Form A', 'Form B', 'Form F', 'Form I'], answer: 2, why: 'Form F is the MOU between buyer and seller.' },
        ],
      },
    ],
  },
  {
    id: 'offplan',
    title: 'Off-Plan Sales Specialist',
    track: 'Sales',
    level: 'Intermediate',
    tagline: 'Launches, payment plans, escrow, Oqood and handover.',
    description: 'Everything you need to advise off-plan buyers with confidence and protect them under Dubai escrow rules.',
    color: '#0f6266',
    lessons: [
      {
        id: 'offplan-1',
        title: 'Reading a launch: developer, location, plan',
        minutes: 11,
        summary: 'How to judge a launch quickly and explain it honestly.',
        sections: [
          { heading: 'Developer track record', paragraphs: ['Check completed projects, delivery delays and quality. A buyer is trusting the developer with money for years; a strong record matters more than a glossy brochure.'] },
          { heading: 'Location and supply', paragraphs: ['Look at what else is being built nearby. Heavy future supply can slow price growth and rents at handover.'] },
          { heading: 'Payment plan', paragraphs: ['Typical structures: a booking amount, instalments during construction and a balance on handover, or post-handover plans spread over a few years. Translate the plan into a monthly figure the client understands.'] },
        ],
        keyTakeaways: ['Developer record first.', 'Check nearby supply.', 'Explain the plan in monthly terms.'],
        quiz: [
          { q: 'What matters most for off-plan risk?', options: ['Brochure design', 'Developer track record', 'Showroom coffee', 'Agent commission'], answer: 1, why: 'Delivery history protects the buyer.' },
          { q: 'Why check nearby supply?', options: ['It affects future prices and rents', 'It is required by Ejari', 'For parking', 'No reason'], answer: 0, why: 'More supply can soften prices and rents.' },
          { q: 'Best way to explain a payment plan?', options: ['Only percentages', 'In monthly amounts the client understands', 'Do not explain', 'Only the total'], answer: 1, why: 'Clients decide on monthly affordability.' },
        ],
      },
      {
        id: 'offplan-2',
        title: 'Escrow, Oqood and buyer protection',
        minutes: 10,
        summary: 'Why off-plan money goes to escrow and how the purchase is registered.',
        sections: [
          { heading: 'Escrow accounts', paragraphs: ['Dubai law requires developers to receive off-plan payments into a project escrow account opened with an approved bank and supervised by RERA. Money is released to the developer as construction progresses.', 'Never accept off-plan funds into any other account. SWK policy: no client money into personal accounts, ever.'] },
          { heading: 'Oqood registration', paragraphs: ['After booking and the sale and purchase agreement (SPA), the developer registers the purchase on Oqood and the buyer pays the DLD registration fee. Confirm the current fee with the developer or DLD.'] },
        ],
        keyTakeaways: ['Off-plan money goes to escrow only.', 'Oqood registers the purchase until handover.', 'No client money into personal accounts.'],
        quiz: [
          { q: 'Which account receives off-plan instalments?', options: ['Agent personal account', 'Project escrow account', 'Any company account', 'Cash'], answer: 1, why: 'Escrow protects off-plan buyers.' },
          { q: 'Who supervises escrow accounts?', options: ['DEWA', 'RERA', 'The buyer', 'The agent'], answer: 1, why: 'RERA supervises project escrow.' },
          { q: 'Can a client pay a deposit into your personal account?', options: ['Yes if small', 'Never', 'Only with a receipt', 'Only for rent'], answer: 1, why: 'SWK policy forbids it in all cases.' },
        ],
      },
      {
        id: 'offplan-3',
        title: 'From booking to handover',
        minutes: 9,
        summary: 'Booking form, SPA, construction updates, snagging and handover.',
        sections: [
          { heading: 'Steps', paragraphs: ['Follow the client after booking; this is where referrals come from.'], points: ['Reservation / booking form and booking amount', 'SPA signed', 'Oqood registration', 'Construction updates every quarter', 'Completion notice and final payment', 'Snagging inspection', 'Handover and title deed'] },
        ],
        keyTakeaways: ['Stay in touch through construction.', 'Recommend a snagging inspection before handover.', 'Handover is a referral moment.'],
        quiz: [
          { q: 'What happens before handover keys are collected?', options: ['Snagging inspection', 'Ejari', 'Form I', 'Nothing'], answer: 0, why: 'Snagging finds defects for the developer to fix.' },
          { q: 'How often should you update an off-plan client?', options: ['Never', 'Every quarter at least', 'Only at handover', 'Daily'], answer: 1, why: 'Regular updates build trust and referrals.' },
          { q: 'Which document is signed after the booking form?', options: ['SPA', 'Form F', 'Ejari', 'Title deed'], answer: 0, why: 'The SPA follows the booking.' },
        ],
      },
    ],
  },
  {
    id: 'compliance',
    title: 'Compliance, Law & Ethics',
    track: 'Compliance',
    level: 'Beginner',
    tagline: 'RERA forms, advertising permits, AML/KYC, data privacy and the SWK code.',
    description: 'The rules that protect clients, the company and your licence. Mandatory for every advisor and refreshed every year.',
    color: '#0A192F',
    lessons: [
      {
        id: 'compliance-1',
        title: 'RERA forms A, B, F and I',
        minutes: 10,
        summary: 'Which form is used when, and why a deal without them is a risk.',
        sections: [
          {
            heading: 'The four forms',
            paragraphs: ['RERA contracts give every party clear terms and commission rights.'],
            points: ['Form A: agreement between the seller and the broker (listing mandate).', 'Form B: agreement between the buyer and the broker.', 'Form F: memorandum of understanding (MOU) between buyer and seller.', 'Form I: agreement between two brokers sharing a deal (agent-to-agent).'],
          },
          { heading: 'Why it matters', paragraphs: ['Without Form A you cannot advertise the unit. Without Form I, commission sharing with another agency can be disputed. Keep signed copies in the client document vault.'] },
        ],
        keyTakeaways: ['A = seller mandate, B = buyer, F = MOU, I = agent to agent.', 'No Form A, no advertising.', 'Store signed forms in SWK OS.'],
        quiz: [
          { q: 'Which form is the buyer–seller MOU?', options: ['Form A', 'Form B', 'Form F', 'Form I'], answer: 2, why: 'Form F is the MOU.' },
          { q: 'Which form covers a deal shared with another agency?', options: ['Form A', 'Form I', 'Form F', 'Form B'], answer: 1, why: 'Form I is between brokers.' },
          { q: 'Can you advertise a resale unit without Form A?', options: ['Yes', 'No', 'Only on Instagram', 'Only for a week'], answer: 1, why: 'Form A and a permit are needed before advertising.' },
        ],
      },
      {
        id: 'compliance-2',
        title: 'Advertising rules and Trakheesi permits',
        minutes: 8,
        summary: 'Every property advert needs a valid permit and honest details.',
        sections: [
          { heading: 'Permits', paragraphs: ['Property adverts in Dubai, including portal listings and social media posts, need a valid advertising permit from RERA (Trakheesi). Show the permit number or QR code as required.'] },
          { heading: 'Honest adverts', paragraphs: ['Use real photos of the actual unit, the true price and correct size. Do not advertise units you have no mandate for, and remove adverts once a unit is sold or rented.'] },
        ],
        keyTakeaways: ['Permit before posting, anywhere.', 'Real photos, real price.', 'Remove sold or rented adverts.'],
        quiz: [
          { q: 'Does an Instagram property post need a permit?', options: ['No', 'Yes', 'Only paid posts', 'Only for villas'], answer: 1, why: 'Property adverts on any channel need a permit.' },
          { q: 'A unit is rented. What do you do with the advert?', options: ['Leave it for leads', 'Remove it', 'Lower the price', 'Change the photos'], answer: 1, why: 'Stale adverts mislead the public.' },
          { q: 'Which photos should an advert use?', options: ['Stock photos', 'Photos of the actual unit', 'Developer renders for resale', 'Any nice photo'], answer: 1, why: 'Adverts must be accurate.' },
        ],
      },
      {
        id: 'compliance-3',
        title: 'Anti-money laundering and KYC',
        minutes: 14,
        summary: 'Know your client, spot red flags and escalate. Real estate agents have legal AML duties in the UAE.',
        sections: [
          { heading: 'Your duty', paragraphs: ['Real estate brokers in the UAE are designated non-financial businesses and professions (DNFBPs) under the federal AML law. SWK must identify clients, understand the source of funds and report suspicious activity through goAML.'] },
          { heading: 'Know your client (KYC)', paragraphs: ['Collect and verify identity (passport or Emirates ID), address and, for companies, the ultimate beneficial owner. Screen names against sanctions lists before the deal proceeds.'] },
          {
            heading: 'Red flags',
            paragraphs: ['Escalate to the compliance officer, never to the client.'],
            points: ['Large cash payments or reluctance to use the banking system', 'Third parties paying for the client with no clear reason', 'Unusual urgency, or price far from market value', 'Complex company structures hiding the real owner', 'Payments in virtual assets without a licensed channel'],
          },
          { heading: 'Do not tip off', paragraphs: ['Never tell a client that a report has been or may be filed. Tipping off is an offence.'] },
        ],
        keyTakeaways: ['Brokers have AML duties by law.', 'Verify ID and source of funds.', 'Escalate red flags internally; never tip off.'],
        quiz: [
          { q: 'Where does SWK report suspicious transactions?', options: ['Instagram', 'goAML', 'Ejari', 'Bayut'], answer: 1, why: 'goAML is the UAE FIU reporting system.' },
          { q: 'A third party with no link to the buyer wants to pay. This is…', options: ['Normal', 'A red flag to escalate', 'A discount chance', 'Required'], answer: 1, why: 'Unexplained third-party payments are a red flag.' },
          { q: 'Should you tell the client you are reporting them?', options: ['Yes', 'No, tipping off is an offence', 'Only if asked', 'Only by email'], answer: 1, why: 'Tipping off is prohibited.' },
        ],
      },
      {
        id: 'compliance-4',
        title: 'Client data privacy and the Leads Vault',
        minutes: 8,
        summary: 'Client details belong to the client and to SWK. Handle them under UAE data protection law and SWK policy.',
        sections: [
          { heading: 'The law', paragraphs: ['The UAE Personal Data Protection Law requires a lawful purpose to process personal data and appropriate security. Use client data only for their property needs.'] },
          { heading: 'SWK rules', paragraphs: ['Some leads are shared with you masked: you can call and message them through SWK Inside, but the number is never shown. Never copy client numbers to personal phones, personal WhatsApp or spreadsheets. Every call and message through SWK Inside is logged.'] },
        ],
        keyTakeaways: ['Use data only for the client\'s purpose.', 'Masked leads stay masked; call through SWK Inside.', 'No client data on personal devices or sheets.'],
        quiz: [
          { q: 'A lead is shared masked. How do you call?', options: ['Ask a colleague for the number', 'Through SWK Inside', 'Search the portal', 'You cannot'], answer: 1, why: 'Masked calls go through the Cloud PBX in SWK Inside.' },
          { q: 'May you export client numbers to a personal sheet?', options: ['Yes', 'No', 'Only top clients', 'Only on weekends'], answer: 1, why: 'Company and legal policy forbid it.' },
          { q: 'Which law governs personal data in the UAE?', options: ['The Personal Data Protection Law', 'The Strata Law', 'The Rent Law', 'None'], answer: 0, why: 'The federal PDPL applies.' },
        ],
      },
      {
        id: 'compliance-5',
        title: 'Money handling: legal payment channels',
        minutes: 6,
        summary: 'Where client money may go, and the zero-tolerance rule.',
        sections: [
          { heading: 'Permitted channels', paragraphs: ['Client funds may only be received through approved channels.'], points: ['SWK company bank account', 'Developer escrow account (off-plan)', 'Manager\'s cheques and post-dated cheques', 'Licensed UAE exchange houses', 'Licensed virtual-asset gateways where permitted'] },
          { heading: 'Zero tolerance', paragraphs: ['Receiving any client money into a personal account leads to dismissal and may be a criminal matter. SWK OS blocks recording such payments.'] },
        ],
        keyTakeaways: ['Company account, escrow or cheque only.', 'Never personal accounts.', 'Record every payment in SWK OS.'],
        quiz: [
          { q: 'Which is NOT a permitted channel?', options: ['SWK company account', 'Developer escrow', 'Agent personal account', 'Manager\'s cheque'], answer: 2, why: 'Personal accounts are forbidden.' },
          { q: 'Consequence of taking client money personally?', options: ['A warning only', 'Dismissal and possible criminal action', 'Nothing', 'A bonus'], answer: 1, why: 'Zero tolerance.' },
          { q: 'Where must payments be recorded?', options: ['SWK OS', 'A notebook', 'WhatsApp', 'Nowhere'], answer: 0, why: 'Every payment is recorded in SWK OS.' },
        ],
      },
    ],
  },
]
