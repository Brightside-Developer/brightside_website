import type { Program } from './types';

export const financialFoundations: Program = {
  id: 'financial-foundations',
  name: 'Financial Foundations',
  tag: 'Adults · Ages 18+',
  media: 'Lessons + Tools',
  summary:
    'Practical, judgment-free lessons that help adults budget, build savings, pay down debt, invest, and plan for retirement with confidence.',
  modules: [
    // ─────────────────────────────────────────────────────────────
    // Module 1: Adult Budgeting
    // ─────────────────────────────────────────────────────────────
    {
      slug: 'adult-budgeting',
      title: 'Adult Budgeting',
      desc: 'The 50/30/20 rule and zero-based budgeting: which method fits your life and income?',
      type: 'Calculator Tool',
      lessons: [
        {
          slug: '50-30-20-rule-explained',
          title: '50/30/20 rule explained',
          minutes: 10,
          body: [
            "The 50/30/20 rule is a simple way to divide your take-home pay into three buckets. About 50% goes to needs such as housing, groceries, utilities, transportation, insurance, and minimum debt payments. About 30% goes to wants such as dining out, travel, hobbies, and streaming services. The remaining 20% goes to savings and paying down debt faster than the minimum.",
            "Here is a worked example. Say your take-home pay, after taxes and payroll deductions, is $4,000 a month. Under the rule, $2,000 would cover needs, $1,200 would cover wants, and $800 would go toward savings and extra debt payments. That $800 could be split, for example, into $400 for an emergency fund and $400 toward a credit card balance.",
            "The percentages are a starting point, not a test you pass or fail. If you live in a high-cost area, your needs may take 60% or more of your pay, and that is common. In that case, you might trim wants to 20% to protect your savings bucket. If you carry high-interest debt, you may choose to send more than 20% toward it for a while.",
            "The rule works best when you know the difference between fixed and variable expenses. Fixed expenses, like rent or a car payment, stay about the same each month. Variable expenses, like groceries, gas, and entertainment, change with your choices. Variable costs are usually where you have the most room to adjust when money is tight.",
          ],
          keyPoints: [
            'Split take-home pay into roughly 50% needs, 30% wants, and 20% savings and extra debt payments.',
            'Adjust the percentages to your real cost of living rather than abandoning the plan.',
            'Variable expenses are usually the easiest place to find room in a budget.',
          ],
          activity:
            'Use the budgeting calculator or a sheet of paper to enter your monthly take-home pay and multiply it by 0.50, 0.30, and 0.20. Then list your actual spending from last month in each bucket and compare it to the targets. Circle one variable expense you could reduce next month.',
          check: {
            question:
              'Under the 50/30/20 rule, how much of a $3,000 monthly take-home pay would go to savings and extra debt payments?',
            options: ['$300', '$600', '$900', '$1,500'],
            answer: 1,
            explain:
              'Twenty percent of $3,000 is $600. Needs would be $1,500 and wants would be $900.',
          },
          resources: [
            { label: 'Consumer Financial Protection Bureau', href: 'https://www.consumerfinance.gov' },
          ],
        },
        {
          slug: 'zero-based-budgeting',
          title: 'Zero-based budgeting',
          minutes: 12,
          body: [
            "Zero-based budgeting means giving every dollar of your income a job before the month begins. You start with your expected income and assign amounts to bills, groceries, savings, debt, and fun until income minus everything you assigned equals zero. Zero does not mean your bank account is empty. It means nothing is left unplanned.",
            "Here is a worked example. Say you expect $3,500 this month. You assign $1,300 to rent, $150 to utilities, $400 to groceries, $250 to transportation, $200 to insurance, $300 to a student loan, $300 to an emergency fund, $200 to dining and entertainment, $150 to personal items, and $250 to a buffer for irregular costs. Those amounts add up to exactly $3,500, so the budget balances to zero.",
            "This method is especially helpful if your income varies, such as with hourly, gig, or commission work. A common approach is to budget based on your lowest typical month, then assign any extra income as it arrives, often to savings or debt first. Zero-based budgeting also makes it easier to plan for irregular costs like car registration or holiday gifts by setting aside a small amount each month.",
            "The trade-off is time. Zero-based budgeting asks you to review your plan every month and adjust categories when real life happens. If you overspend in one category, you move money from another so the plan still balances. Many people find this extra attention is exactly what helps them stop wondering where their money went.",
          ],
          keyPoints: [
            'Every dollar of income is assigned a purpose until income minus the plan equals zero.',
            'It works well for variable incomes when you budget from your lowest typical month.',
            'When you overspend in one category, move money from another so the plan stays balanced.',
          ],
          activity:
            'Write your expected income for next month at the top of a page. List every category you expect to spend or save in and assign a dollar amount to each. Keep adjusting until the total assigned equals your income exactly, then compare this plan to a 50/30/20 split of the same income.',
          check: {
            question: 'In a zero-based budget, what does reaching zero mean?',
            options: [
              'Your checking account balance is zero at the end of the month',
              'You have stopped spending on wants entirely',
              'Every dollar of expected income has been assigned a purpose',
              'You have paid off all of your debt',
            ],
            answer: 2,
            explain:
              'Zero means income minus everything you assigned equals zero. Savings counts as an assignment, so money can still sit in your accounts.',
          },
        },
        {
          slug: 'budgeting-apps-compared',
          title: 'Budgeting apps compared',
          minutes: 9,
          body: [
            "The best budgeting tool is the one you will actually use. Most options fall into a few categories: the free tools built into your bank or credit union app, automatic tracking apps that link to your accounts, envelope-style or zero-based apps that ask you to assign every dollar, and do-it-yourself spreadsheets or paper notebooks. Each fits a different personality and level of involvement.",
            "Automatic tracking apps pull in transactions and sort them into categories for you, which saves time. The trade-off is that you must share account access with a third party, categories can be wrong, and it is easy to look at the numbers without changing behavior. Before linking accounts, read how the app stores and uses your data and whether it sells information to advertisers.",
            "Envelope-style and zero-based apps require more hands-on work, but that effort is the point. Assigning each dollar and logging spending makes you more aware of every choice. Some of these apps charge a subscription fee, so check whether the cost fits your budget and whether a free trial lets you test it first.",
            "Spreadsheets and paper cost little or nothing and give you full control and privacy. A simple spreadsheet with columns for date, item, category, and amount can do everything a basic app does. Paper works well for people who remember better when they write things down. The downside is that you must enter everything yourself and stay consistent.",
            "When comparing any tool, ask a few questions. Is it free or paid? Does it sync automatically or require manual entry? Can you share it with a partner? Does it support the method you chose, such as 50/30/20 or zero-based? Try one option for a full month before deciding whether it works for you.",
          ],
          keyPoints: [
            'Budgeting tools range from bank-provided trackers and linked apps to envelope-style apps, spreadsheets, and paper.',
            'Weigh convenience against privacy, cost, and how much hands-on involvement helps you stay on track.',
            'Test any tool for at least a full month before judging whether it fits.',
          ],
          activity:
            'Pick two tool types from this lesson, such as your bank app and a spreadsheet. For each, write down the cost, whether it syncs automatically, how it handles your data, and whether it supports your budgeting method. Choose one and commit to using it every week for the next month.',
          check: {
            question: 'What is a key trade-off of budgeting apps that automatically link to your bank accounts?',
            options: [
              'They require sharing account access with a third party, so privacy and data use matter',
              'They cannot categorize any transactions',
              'They only work with the zero-based method',
            ],
            answer: 0,
            explain:
              'Automatic syncing saves time, but you are giving another company access to your financial data, so review its privacy practices first.',
          },
        },
      ],
    },

    // ─────────────────────────────────────────────────────────────
    // Module 2: Emergency Fund
    // ─────────────────────────────────────────────────────────────
    {
      slug: 'emergency-fund',
      title: 'Emergency Fund',
      desc: 'Why 3–6 months of expenses is your most important financial foundation, and how to build it.',
      type: 'Lesson + Worksheet',
      lessons: [
        {
          slug: 'what-counts-as-an-emergency',
          title: 'What counts as an emergency?',
          minutes: 9,
          body: [
            "An emergency fund is money set aside for unexpected, necessary expenses so you do not have to rely on credit cards, payday loans, or borrowing from family. Without one, a single car repair or medical bill can start a cycle of high-interest debt. Many experts suggest saving three to six months of essential living expenses.",
            "A useful test has three parts: is it unexpected, is it necessary, and is it urgent? A job loss, a sudden medical bill, an emergency car repair you need to get to work, or a broken furnace in winter usually passes all three. A sale on a new phone, a vacation, or holiday gifts do not, because they are either optional or predictable.",
            "Predictable but irregular costs deserve their own plan. Annual insurance premiums, car registration, back-to-school costs, and holidays happen every year, even if not every month. Setting aside a small amount each month in separate savings for these keeps your emergency fund free for true surprises.",
            "To size your fund, add up only your essential monthly costs: housing, utilities, groceries, insurance, transportation, and minimum debt payments. If those total $2,500 a month, three months is $7,500 and six months is $15,000. People with variable income, a single household income, or dependents often aim toward the higher end.",
          ],
          keyPoints: [
            'A true emergency is unexpected, necessary, and urgent.',
            'Plan separately for predictable irregular costs so they do not drain your emergency fund.',
            'Size your fund from essential monthly expenses, typically three to six months worth.',
          ],
          activity:
            'Worksheet: list your essential monthly expenses and total them. Multiply the total by 3 and by 6 to find your target range. Then list three predictable irregular costs you face each year and divide each by 12 to see how much to set aside monthly.',
          check: {
            question: 'Which of these is the best example of a true emergency expense?',
            options: [
              'Annual car registration renewal',
              'A limited-time sale on a laptop',
              'Holiday gifts for family',
              'An urgent car repair you need to get to work',
            ],
            answer: 3,
            explain:
              'An urgent repair is unexpected, necessary, and time-sensitive. Registration and holidays are predictable, and a sale is optional.',
          },
          resources: [{ label: 'Brightside medical finances guide', href: '/medical' }],
        },
        {
          slug: 'where-to-keep-your-fund',
          title: 'Where to keep your fund',
          minutes: 10,
          body: [
            "Your emergency fund needs to be safe and easy to reach, but not so easy that you dip into it for everyday spending. That is why many people keep it in a separate savings account rather than their checking account. Out of sight and one transfer away is a good balance.",
            "Common options include traditional savings accounts, high-yield savings accounts, and money market accounts. Traditional savings accounts are simple but often pay little interest. High-yield savings accounts, often offered by online banks and some credit unions, usually pay more while keeping your money accessible. Money market accounts combine some savings and checking features and may limit the number of transactions.",
            "Make sure the account is protected. Deposits at banks insured by the FDIC, and at credit unions insured by the National Credit Union Administration, are covered up to legal limits if the institution fails. You can confirm a bank's insurance status and the current coverage rules at fdic.gov.",
            "The stock market is generally not a good home for emergency money. Investments can drop in value right when you need cash, such as during a recession when job losses are more common. Certificates of deposit can work for part of a larger fund, but they often charge a penalty if you withdraw early, so keep at least a portion in an account you can access right away.",
          ],
          keyPoints: [
            'Keep your emergency fund separate from checking but easy to transfer within a day or two.',
            'Choose an insured account, such as an FDIC-insured bank or NCUA-insured credit union.',
            'Avoid keeping emergency money in investments that can lose value when you need them.',
          ],
          activity:
            'Look up the savings options at your current bank or credit union and one other insured institution. Compare the interest rate, minimum balance, monthly fees, and how long transfers take. Note which one best fits your emergency fund.',
          check: {
            question: 'Why is the stock market usually a poor place for an emergency fund?',
            options: [
              'Stocks cannot be sold on weekdays',
              'Investments can fall in value right when you need the money',
              'Stocks are insured by the FDIC',
              'Investment accounts never grow over time',
            ],
            answer: 1,
            explain:
              'Emergency money must be there when you need it. Investments can lose value in the short term, often during the same downturns that cause job losses.',
          },
          resources: [{ label: 'FDIC', href: 'https://www.fdic.gov' }],
        },
        {
          slug: 'building-it-on-a-tight-budget',
          title: 'Building it on a tight budget',
          minutes: 11,
          body: [
            "Three to six months of expenses can feel out of reach when money is already tight. The key is to start small and build momentum. Many people set a first milestone of $500 or $1,000, which can cover a common car repair or medical copay and keep you out of high-interest debt.",
            "Small amounts add up. Saving $25 a week becomes $1,300 in a year. Saving $10 a day becomes about $3,650 in a year. If you reach a $1,000 starter goal at $25 a week, it would take 40 weeks, and you could then keep going toward one month of expenses.",
            "Automation makes saving easier. Set up an automatic transfer to savings on the same day your paycheck arrives, so the money moves before you have a chance to spend it. If your employer allows it, you may be able to split your direct deposit so a set amount lands directly in savings.",
            "Look for one-time boosts as well. Tax refunds, work bonuses, cash gifts, or money from selling items you no longer use can jump-start your fund. When you pay off a bill or get a raise, redirect some or all of that freed-up money to savings before your spending adjusts upward.",
            "If you have to use the fund, that is what it is for. Do not feel guilty. Simply restart your automatic transfers and rebuild over time.",
          ],
          keyPoints: [
            'Start with a small milestone, such as $500 or $1,000, before aiming for months of expenses.',
            'Automate transfers on payday so saving happens before spending.',
            'Redirect windfalls, raises, and paid-off bills toward savings.',
          ],
          activity:
            'Worksheet: choose a starter goal and a weekly amount you can realistically save. Divide the goal by the weekly amount to find how many weeks it will take. Then schedule an automatic transfer for your next payday.',
          check: {
            question: 'If you save $20 a week, about how long will it take to reach a $1,000 starter emergency fund?',
            options: ['10 weeks', '25 weeks', '50 weeks'],
            answer: 2,
            explain: '$1,000 divided by $20 a week equals 50 weeks, or just under one year.',
          },
        },
      ],
    },

    // ─────────────────────────────────────────────────────────────
    // Module 3: Renting vs. Buying
    // ─────────────────────────────────────────────────────────────
    {
      slug: 'renting-vs-buying',
      title: 'Renting vs. Buying',
      desc: 'Is homeownership right for you? Understanding mortgages, down payments, and the true cost of owning.',
      type: 'Calculator Tool',
      lessons: [
        {
          slug: 'the-real-cost-of-renting',
          title: 'The real cost of renting',
          minutes: 10,
          body: [
            "Renting is sometimes described as throwing money away, but that is not the full picture. Rent buys you a place to live, plus flexibility and freedom from many costs that homeowners carry. The landlord generally pays for major repairs, property taxes, and building insurance, and you can move when your lease ends.",
            "Still, renting has its own costs beyond the monthly rent. Common extras include a security deposit, application fees, renters insurance, utilities, parking, pet fees, and moving costs. Rent can also rise when your lease renews, so it helps to budget for possible increases.",
            "Here is a worked example. Say your rent is $1,500 a month, renters insurance is $15, and utilities average $150. Your monthly housing cost is about $1,665, or roughly $19,980 a year. If your rent rose by 4% at renewal, the next year's rent would be $1,560 a month, adding $720 over the year.",
            "Renting does not build home equity, but it can free up money and time. If renting costs less than owning a comparable home, investing the difference consistently can also build wealth over time, though investments carry risk. The right answer depends on your goals, your local market, and how long you plan to stay.",
          ],
          keyPoints: [
            'Renting provides flexibility and shifts many repair and tax costs to the landlord.',
            'Count all renting costs, including deposits, insurance, utilities, fees, and possible rent increases.',
            'Renting does not build equity, but the money it frees up can be saved or invested.',
          ],
          activity:
            'Use the housing calculator or a worksheet to total your full monthly renting cost, including rent, renters insurance, utilities, parking, and fees. Multiply by 12 for the yearly total, then estimate next year using a 3% to 5% increase.',
          check: {
            question: 'Which cost does a renter typically NOT pay directly?',
            options: [
              'Renters insurance',
              'Property taxes on the building',
              'A security deposit',
              'Moving costs',
            ],
            answer: 1,
            explain:
              'Property taxes are paid by the owner, though they may be reflected in the rent you are charged.',
          },
        },
        {
          slug: 'mortgage-basics',
          title: 'Mortgage basics',
          minutes: 14,
          body: [
            "A mortgage is a long-term loan used to buy a home, with the home itself serving as collateral. If payments are not made, the lender can eventually take the home through foreclosure. Common loan terms are 15 or 30 years. A shorter term usually means higher monthly payments but much less total interest.",
            "Your down payment is the portion of the price you pay upfront. A larger down payment means a smaller loan, lower monthly payments, and less interest. With many conventional loans, putting down less than 20% usually means paying private mortgage insurance, which protects the lender and adds to your monthly cost.",
            "Here is a worked example using hypothetical round numbers. Say you buy a $300,000 home with 10% down, or $30,000, and borrow $270,000. Assuming a 30-year fixed rate of 6%, used only for illustration and not a current rate, the principal and interest payment would be about $1,619 a month. Over 30 years you would pay roughly $583,000 in total, meaning about $313,000 of that is interest.",
            "Your monthly housing payment is usually more than principal and interest. Lenders often collect property taxes and homeowners insurance through an escrow account, and you may also owe mortgage insurance and homeowners association dues. People sometimes summarize this as PITI: principal, interest, taxes, and insurance.",
            "Your credit score, debt-to-income ratio, and down payment all affect the rate you are offered. Even a small difference in rate can change your total cost by thousands of dollars, so compare official loan estimates from several lenders before choosing one.",
          ],
          keyPoints: [
            'A mortgage is secured by the home, and shorter terms usually cost less in total interest.',
            'Your full payment often includes taxes, insurance, and possibly mortgage insurance and HOA dues.',
            'Compare loan estimates from multiple lenders, since small rate differences add up over decades.',
          ],
          activity:
            'Use the mortgage calculator to enter a hypothetical home price, down payment, rate, and term. Note the monthly principal and interest and the total interest paid. Then change only the term from 30 years to 15 years and compare the results.',
          check: {
            question: 'What does a larger down payment usually do?',
            options: [
              'Increases the loan amount',
              'Removes property taxes',
              'Lowers the loan amount and total interest paid',
              'Lengthens the loan term',
            ],
            answer: 2,
            explain:
              'Paying more upfront means borrowing less, which lowers monthly payments and total interest, and may help you avoid mortgage insurance.',
          },
          resources: [
            { label: 'CFPB: Buying a house', href: 'https://www.consumerfinance.gov/owning-a-home/' },
          ],
        },
        {
          slug: 'when-buying-makes-sense',
          title: 'When buying makes sense',
          minutes: 12,
          body: [
            "Buying a home can build equity, provide stability, and give you control over your space. It also requires a long-term commitment and ongoing costs that renters do not face. The question is not whether buying is good or bad, but whether it fits your life and finances right now.",
            "Time is one of the biggest factors. Buying and selling a home involves closing costs, agent fees, and moving expenses. A common rule of thumb is that buying tends to make more financial sense if you plan to stay roughly five years or longer, because it takes time for equity and possible appreciation to outweigh those transaction costs.",
            "Budget for the true cost of owning. Beyond the mortgage payment, plan for property taxes, homeowners insurance, maintenance, and repairs. Many people budget about 1% of the home's value per year for maintenance, so a $300,000 home might need about $3,000 a year, or $250 a month, set aside for upkeep.",
            "You may be ready to buy if you have stable income, a solid credit history, money for a down payment and closing costs, and an emergency fund that will still be intact after you move in. Draining all your savings to buy a home leaves you exposed if the water heater breaks or your income drops.",
            "If you are not ready yet, that is fine. Renting while you build savings, improve your credit, and learn about your local market is a reasonable plan. Many areas also offer first-time homebuyer education and assistance programs, and the CFPB has free guides on the process.",
          ],
          keyPoints: [
            'Buying often makes more sense if you plan to stay about five years or longer.',
            'Budget for taxes, insurance, and maintenance, often around 1% of the home value per year.',
            'Keep an emergency fund intact after paying your down payment and closing costs.',
          ],
          activity:
            'Use the rent-versus-buy calculator to compare your current monthly rent with an estimated monthly cost of owning a similar home, including mortgage, taxes, insurance, and 1% annual maintenance divided by 12. Note how many years you expect to stay and whether your emergency fund would remain intact.',
          check: {
            question: 'Why does the length of time you plan to stay matter when deciding to buy?',
            options: [
              'Mortgages are only available to people who stay ten years',
              'Closing costs and selling costs take time to be outweighed by equity',
              'Home values always double after five years',
            ],
            answer: 1,
            explain:
              'Buying and selling involve significant one-time costs. Staying longer gives equity and any appreciation more time to make up for them.',
          },
          resources: [
            { label: 'CFPB: Buying a house', href: 'https://www.consumerfinance.gov/owning-a-home/' },
          ],
        },
      ],
    },

    // ─────────────────────────────────────────────────────────────
    // Module 4: Tackling Debt
    // ─────────────────────────────────────────────────────────────
    {
      slug: 'tackling-debt',
      title: 'Tackling Debt',
      desc: 'Snowball vs. avalanche: two proven strategies for paying off debt faster.',
      type: 'Payoff Calculator',
      lessons: [
        {
          slug: 'debt-snowball-method',
          title: 'Debt snowball method',
          minutes: 10,
          body: [
            "The debt snowball method focuses on motivation. You list your debts from the smallest balance to the largest, ignoring interest rates. You make minimum payments on everything, then put every extra dollar toward the smallest balance until it is gone.",
            "When the smallest debt is paid off, you roll its payment into the next smallest debt. The amount you can throw at each new debt grows over time, like a snowball rolling downhill. Each payoff frees up more money for the next one.",
            "Here is a worked example. Say you owe $800 on a store card, $4,000 on a credit card, and $6,000 on a car loan. You have $200 a month extra beyond your minimums. With the snowball method, all $200 goes to the $800 store card first. Once it is paid, that $200 plus the store card's old minimum payment go toward the $4,000 credit card.",
            "The biggest benefit is quick wins. Paying off a whole account early can build confidence and help you stick with the plan. The trade-off is that you may pay more total interest than with other methods if your larger debts carry higher rates.",
          ],
          keyPoints: [
            'List debts from smallest balance to largest and attack the smallest first.',
            'Roll each paid-off payment into the next debt so your payments grow.',
            'Quick wins build motivation, though you may pay more total interest.',
          ],
          activity:
            'List each of your debts with its balance, interest rate, and minimum payment. Sort them from smallest to largest balance. Use the payoff calculator to see how long the snowball method would take with the extra amount you can afford each month.',
          check: {
            question: 'With the debt snowball method, which debt do you pay extra on first?',
            options: [
              'The one with the smallest balance',
              'The one with the highest interest rate',
              'The one with the largest balance',
              'The oldest debt',
            ],
            answer: 0,
            explain:
              'The snowball method targets the smallest balance first for quick wins, regardless of interest rate.',
          },
        },
        {
          slug: 'debt-avalanche-method',
          title: 'Debt avalanche method',
          minutes: 11,
          body: [
            "The debt avalanche method focuses on saving money. You list your debts from the highest interest rate to the lowest. You make minimum payments on everything, then direct every extra dollar to the debt with the highest rate.",
            "Using the same debts from the snowball lesson, say the $4,000 credit card charges 24%, the $800 store card charges 12%, and the $6,000 car loan charges 6%. With the avalanche method, your extra $200 a month goes to the $4,000 credit card first, because it is costing you the most in interest each month.",
            "Mathematically, the avalanche method usually results in paying less total interest and getting out of debt sooner, because you shrink your most expensive balances first. The trade-off is that your first payoff may take longer, which can feel discouraging if the high-rate debt is also large.",
            "Neither method works without a budget that frees up extra money and a commitment to stop adding new debt. Some people use a hybrid: knock out one very small debt for a quick win, then switch to the avalanche order. The best method is the one you will stick with until the last balance is gone.",
          ],
          keyPoints: [
            'List debts from highest interest rate to lowest and attack the highest rate first.',
            'The avalanche method usually minimizes total interest paid.',
            'Choose the method you will stick with, and avoid adding new debt along the way.',
          ],
          activity:
            'Sort your debts from highest to lowest interest rate. Use the payoff calculator to compare the avalanche order with the snowball order using the same extra monthly payment. Note the difference in payoff time and total interest.',
          check: {
            question: 'What is the main advantage of the debt avalanche method?',
            options: [
              'It always produces the fastest first payoff',
              'It eliminates minimum payments',
              'It improves your credit score overnight',
              'It usually minimizes the total interest you pay',
            ],
            answer: 3,
            explain:
              'By targeting the highest rate first, the avalanche method reduces the most expensive debt fastest, which usually lowers total interest.',
          },
        },
        {
          slug: 'negotiating-lower-interest-rates',
          title: 'Negotiating lower interest rates',
          minutes: 9,
          body: [
            "Your interest rate is not always set in stone. Credit card companies and some lenders may lower your rate if you ask, especially if you have a history of on-time payments. A short phone call can save you real money.",
            "Here is a rough example. On a $5,000 credit card balance, the difference between a 24% and an 18% annual rate is about $300 a year in interest if the balance stayed the same. As you pay the balance down, that lower rate also means more of each payment goes toward principal.",
            "Before you call, gather your account details, your payment history, and your current credit score if you have access to it. Be polite and direct: explain that you have been a reliable customer and ask whether they can lower your rate. If the first representative says no, you can ask whether someone else can review the request, or try again in a few months.",
            "Other options include a balance transfer to a card with a low promotional rate, or a debt consolidation loan with a lower fixed rate. Read the terms carefully, including transfer fees and what happens when a promotional rate ends. If you are struggling to make payments, reach out to your lender early to ask about hardship programs, and be cautious of companies that charge large upfront fees to settle debt.",
            "Checking your credit reports helps too. Errors can lead to higher rates, and you can get free reports from each of the three major credit bureaus at AnnualCreditReport.com.",
          ],
          keyPoints: [
            'Lenders may lower your rate if you ask, especially with a history of on-time payments.',
            'Read the fine print on balance transfers and consolidation loans before signing.',
            'Check your credit reports for errors that could be raising your rates.',
          ],
          activity:
            'Write a short script for calling a lender: your name, account, how long you have paid on time, and a clear request for a lower rate. Pick one card or loan and make the call this week. Record the result and any new rate.',
          check: {
            question: 'Before accepting a balance transfer offer, what should you check?',
            options: [
              'Only the color of the card',
              'The transfer fee and the rate after the promotional period ends',
              'Whether the card offers travel rewards',
            ],
            answer: 1,
            explain:
              'Transfer fees and post-promotion rates determine whether the transfer actually saves you money.',
          },
          resources: [
            { label: 'AnnualCreditReport.com', href: 'https://www.annualcreditreport.com' },
            { label: 'Consumer Financial Protection Bureau', href: 'https://www.consumerfinance.gov' },
          ],
        },
      ],
    },

    // ─────────────────────────────────────────────────────────────
    // Module 5: Investing 101
    // ─────────────────────────────────────────────────────────────
    {
      slug: 'investing-101',
      title: 'Investing 101',
      desc: 'Index funds, compound interest, and why starting early is the greatest financial advantage you have.',
      type: 'Lesson + Simulator',
      lessons: [
        {
          slug: 'stocks-bonds-and-funds',
          title: 'Stocks, bonds, and funds',
          minutes: 12,
          body: [
            "Saving protects your money, while investing aims to grow it over time, often faster than inflation. Investing always involves risk, including the possibility of losing money. Understanding the basic building blocks helps you make informed choices.",
            "A stock is a small share of ownership in a company. If the company grows and earns more, the stock may rise in value, and some companies pay dividends. Stock prices can also swing widely in the short term. A bond is a loan you make to a company or government in exchange for interest payments. Bonds are generally less volatile than stocks but tend to offer lower long-term returns.",
            "A fund pools money from many investors to buy many stocks, bonds, or both. Mutual funds and exchange-traded funds, or ETFs, are two common types. An index fund is a fund designed to track a market index, such as a broad measure of large U.S. companies, rather than trying to pick winners.",
            "Index funds are popular with beginners because they offer instant diversification and often have low fees. Diversification means spreading your money across many investments so that one company's problems do not sink your whole portfolio. Fees are measured by the expense ratio, the percentage of your investment charged each year, and lower fees leave more of your return in your pocket.",
          ],
          keyPoints: [
            'Stocks are ownership, bonds are loans, and funds pool many investments together.',
            'Index funds track a market index and offer broad diversification, often at low cost.',
            'All investing carries risk, including the possible loss of money.',
          ],
          activity:
            'Open the Brightside market simulator and build a practice portfolio with a mix of several companies from different industries. Track it for two weeks and note how individual stocks moved compared with the portfolio as a whole.',
          check: {
            question: 'What is an index fund designed to do?',
            options: [
              'Guarantee a fixed return each year',
              'Pick only the best-performing stocks',
              'Track the performance of a market index',
              'Lend money to a single company',
            ],
            answer: 2,
            explain:
              'An index fund aims to match a market index rather than beat it, which provides diversification and often lower fees.',
          },
          resources: [
            { label: 'Practice investing in the Brightside market simulator', href: '/simulator' },
            { label: 'Investor.gov (SEC)', href: 'https://www.investor.gov' },
          ],
        },
        {
          slug: 'the-power-of-compound-interest',
          title: 'The power of compound interest',
          minutes: 11,
          body: [
            "Compound growth means you earn returns not only on the money you put in, but also on the returns you have already earned. Over time, this snowball effect can become larger than your own contributions. Time is the most important ingredient.",
            "Here is a worked example with hypothetical numbers, assuming a 7% average annual return, which is not guaranteed. If you invest $2,400 a year, or $200 a month, for 30 years, you would contribute $72,000 and could end up with roughly $227,000. If you start 10 years later and invest the same $2,400 a year for 20 years, you would contribute $48,000 and end up with roughly $98,000.",
            "Waiting ten years cost $24,000 in contributions but more than $125,000 in potential ending value. That gap comes from compounding. The earliest dollars have the most time to grow.",
            "A quick shortcut is the Rule of 72. Divide 72 by an annual return to estimate how many years it takes money to double. At 7%, money doubles roughly every 10 years. Real returns vary from year to year, and some years are negative, so these figures are illustrations, not promises.",
          ],
          keyPoints: [
            'Compounding means earning returns on your past returns as well as your contributions.',
            'Starting earlier can matter more than contributing larger amounts later.',
            'Use the Rule of 72 to estimate doubling time, but remember returns are not guaranteed.',
          ],
          activity:
            'Use the Investor.gov compound interest calculator to enter a monthly amount you could invest, an assumed rate, and two different time horizons, such as 20 and 30 years. Write down how much of each ending balance came from your contributions versus growth.',
          check: {
            question: 'Using the Rule of 72, about how long would it take money to double at a 6% average annual return?',
            options: ['6 years', '12 years', '18 years', '72 years'],
            answer: 1,
            explain: '72 divided by 6 equals 12, so money would double in about 12 years at that assumed rate.',
          },
          resources: [
            {
              label: 'Investor.gov compound interest calculator',
              href: 'https://www.investor.gov/financial-tools-calculators/calculators/compound-interest-calculator',
            },
          ],
        },
        {
          slug: 'opening-your-first-brokerage-account',
          title: 'Opening your first brokerage account',
          minutes: 12,
          body: [
            "A brokerage account lets you buy and sell investments such as stocks, bonds, and funds. A standard taxable brokerage account has no special tax benefits, but it also has no special withdrawal rules. Retirement accounts like IRAs can be opened at many of the same firms and offer tax advantages in exchange for rules on when you can withdraw.",
            "Before investing, make sure your foundation is in place. Ideally, you have a starter emergency fund, you are paying down high-interest debt, and you are getting any employer retirement match. Money you will need within the next few years usually belongs in savings, not investments.",
            "When choosing a firm, compare account fees, minimum balances, the investments offered, fund expense ratios, ease of use, and customer service. Check that the firm and any financial professional you work with are registered. FINRA offers a free tool called BrokerCheck, and Investor.gov has resources for researching investment professionals.",
            "Opening an account usually requires your Social Security number, a government ID, your employment information, and a bank account to transfer money from. After funding the account, you choose your investments. Many beginners start with a broadly diversified, low-cost index fund and set up automatic monthly contributions.",
            "Investing involves risk, and prices will rise and fall. A long-term plan and steady contributions tend to work better than reacting to headlines. This lesson is general education, not individual advice, so consider your own goals and situation.",
          ],
          keyPoints: [
            'Build an emergency fund and capture any employer match before investing in a taxable account.',
            'Compare fees, minimums, and investment options, and verify registration with FINRA and Investor.gov.',
            'Automatic contributions to diversified, low-cost investments support a long-term approach.',
          ],
          activity:
            'Create a checklist for opening an account: the documents you need, the account type you want, the fees you will compare, and how much you plan to contribute each month. Practice placing trades in the Brightside simulator before using real money.',
          check: {
            question: 'Which step should usually come before investing in a taxable brokerage account?',
            options: [
              'Building a starter emergency fund',
              'Buying a single stock you heard about online',
              'Closing your checking account',
            ],
            answer: 0,
            explain:
              'An emergency fund keeps you from having to sell investments at a bad time when an unexpected expense hits.',
          },
          resources: [
            { label: 'FINRA for investors', href: 'https://www.finra.org/investors' },
            { label: 'Practice investing in the Brightside market simulator', href: '/simulator' },
          ],
        },
      ],
    },

    // ─────────────────────────────────────────────────────────────
    // Module 6: Retirement Planning
    // ─────────────────────────────────────────────────────────────
    {
      slug: 'retirement-planning',
      title: 'Retirement Planning',
      desc: 'Understanding 401(k)s, IRAs, employer matches, and how to plan confidently for the future.',
      type: 'Guide',
      lessons: [
        {
          slug: 'what-is-a-401k',
          title: 'What is a 401(k)?',
          minutes: 11,
          body: [
            "A 401(k) is a retirement savings plan offered by many employers. You choose a percentage of each paycheck to contribute, and that money is invested in options your plan offers, often including target-date funds and index funds. Similar plans at nonprofits and government employers may be called 403(b) or 457(b) plans.",
            "With a traditional 401(k), contributions come out of your paycheck before income tax, which lowers your taxable income today. The money grows tax-deferred, and you pay income tax when you withdraw it in retirement. Many plans also offer a Roth 401(k) option, where you contribute after-tax money and qualified withdrawals in retirement are tax-free.",
            "Withdrawing money before retirement age usually comes with costs. In general, withdrawals before age 59 and a half may trigger income tax plus an additional penalty, though there are some exceptions. That is why a 401(k) is for long-term savings, while your emergency fund covers short-term needs.",
            "The IRS sets annual limits on how much you can contribute, and those limits can change each year. Check irs.gov or your plan administrator for the current numbers. Social Security can provide a base of retirement income, but for most people it is not enough on its own, which is why personal savings matter.",
          ],
          keyPoints: [
            'A 401(k) is an employer retirement plan funded through automatic paycheck contributions.',
            'Traditional contributions are pre-tax and taxed on withdrawal, while Roth contributions are after-tax.',
            'Early withdrawals may cost taxes and penalties, and the IRS sets annual contribution limits.',
          ],
          activity:
            'Find your employer benefits information or plan website. Write down whether you are enrolled, your current contribution percentage, whether a Roth option is offered, and which investment you are in. If you do not have a workplace plan, note that and continue to the IRA lesson.',
          check: {
            question: 'How are traditional 401(k) contributions generally treated for taxes?',
            options: [
              'Taxed now, and withdrawals are always tax-free',
              'Never taxed at any point',
              'Taxed twice, once now and once later',
              'Made before income tax, with taxes paid on withdrawal',
            ],
            answer: 3,
            explain:
              'Traditional contributions lower your taxable income today, and you pay income tax when you take the money out in retirement.',
          },
          resources: [{ label: 'IRS: Retirement plans', href: 'https://www.irs.gov/retirement-plans' }],
        },
        {
          slug: 'roth-vs-traditional-ira',
          title: 'Roth vs. Traditional IRA',
          minutes: 12,
          body: [
            "An Individual Retirement Account, or IRA, is a retirement account you open yourself rather than through an employer. You can open one at many banks and brokerage firms, and you choose your own investments. IRAs are useful whether or not you have a workplace plan.",
            "With a Traditional IRA, contributions may be tax-deductible, depending on your income and whether you or a spouse have a workplace plan. Your money grows tax-deferred, and withdrawals in retirement are taxed as income. With a Roth IRA, you contribute money you have already paid tax on. Your money grows, and qualified withdrawals in retirement are tax-free.",
            "A simple way to think about the choice is when you would rather pay tax. If you expect your tax rate to be higher in retirement than it is now, a Roth may be appealing. If you expect it to be lower, a Traditional IRA may be appealing. Many people early in their careers lean Roth, but it depends on your situation, and some people use both over time.",
            "Rules apply to both. The IRS sets annual contribution limits, and Roth IRA eligibility and Traditional IRA deductibility have income limits that change over time, so check irs.gov for current figures. Withdrawals generally have to meet certain conditions, such as age and how long the account has been open, to avoid taxes or penalties.",
          ],
          keyPoints: [
            'Roth IRA contributions are after-tax, and qualified withdrawals are tax-free.',
            'Traditional IRA contributions may be tax-deductible, and withdrawals are taxed as income.',
            'The IRS sets annual contribution and income limits, so check irs.gov for current rules.',
          ],
          activity:
            'Make a two-column chart labeled Roth and Traditional. Under each, list when you pay tax, how withdrawals are treated, and one reason it might fit your situation. Then visit irs.gov to find this year’s contribution limit and income rules.',
          check: {
            question: 'Which statement about a Roth IRA is correct?',
            options: [
              'Contributions are made with after-tax money, and qualified withdrawals are tax-free',
              'Contributions are always tax-deductible',
              'All withdrawals are taxed as regular income',
            ],
            answer: 0,
            explain:
              'With a Roth IRA, you pay tax up front, and qualified withdrawals in retirement come out tax-free.',
          },
          resources: [{ label: 'IRS: Retirement plans', href: 'https://www.irs.gov/retirement-plans' }],
        },
        {
          slug: 'maximizing-your-employer-match',
          title: 'Maximizing your employer match',
          minutes: 10,
          body: [
            "Many employers match part of what you contribute to your workplace retirement plan. A match is extra money added to your account because you saved. Not contributing enough to get the full match means leaving part of your compensation on the table.",
            "Matches are described in different ways, so read your plan details. A common example is a 50% match on contributions up to 6% of salary. Another is a dollar-for-dollar match up to a certain percentage. Some employers contribute without requiring you to contribute at all.",
            "Here is a worked example with hypothetical numbers. Say you earn $50,000 a year and your employer matches 50% of your contributions up to 6% of salary. If you contribute 6%, or $3,000, your employer adds $1,500. If you contribute only 3%, or $1,500, your employer adds just $750, so you miss out on $750 a year before any investment growth.",
            "Check your plan's vesting schedule. Vesting determines when the employer's contributions fully belong to you. Your own contributions are always yours, but if you leave a job before you are fully vested, you may lose some or all of the employer match.",
            "If you cannot afford the full match right away, start with what you can and increase your contribution by 1% each year or each time you get a raise. Many plans offer automatic increase features that do this for you.",
          ],
          keyPoints: [
            'An employer match is additional compensation you receive only if you contribute.',
            'Contribute at least enough to capture the full match if you can.',
            'Learn your vesting schedule so you know when matched money is fully yours.',
          ],
          activity:
            'Look up your employer match formula and vesting schedule. Calculate how much you need to contribute each year to get the full match, and how much matched money you would receive. If you are below the full match, set a date to raise your contribution.',
          check: {
            question:
              'You earn $60,000 and your employer matches 100% of contributions up to 4% of salary. How much does the employer add if you contribute 4%?',
            options: ['$1,200', '$2,400', '$4,800', '$6,000'],
            answer: 1,
            explain: '4% of $60,000 is $2,400. A 100% match means your employer adds the same $2,400.',
          },
          resources: [{ label: 'IRS: Retirement plans', href: 'https://www.irs.gov/retirement-plans' }],
        },
      ],
    },
  ],
};
