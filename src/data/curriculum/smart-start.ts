import type { Program } from './types';

export const smartStart: Program = {
  id: 'smart-start',
  name: 'Smart Start',
  tag: 'Middle & High School · Ages 11–18',
  media: 'Lessons + Worksheets',
  summary:
    "Practical money lessons for teens covering paychecks, budgeting, credit, banking, paying for college, and shopping smart, so you start adult life ahead instead of behind.",
  modules: [
    {
      slug: 'your-first-paycheck',
      title: 'Your First Paycheck',
      desc: "Breaking down taxes, deductions, and net vs. gross pay so your first job isn't a surprise.",
      type: 'Lesson + Calculator',
      lessons: [
        {
          slug: 'gross-vs-net-pay',
          title: 'Gross vs. net pay',
          minutes: 8,
          body: [
            "You just landed your first job at a smoothie shop. You worked 20 hours at your hourly rate, did the math in your head, and already spent the money on new sneakers. Then the paycheck arrives and it is smaller than you expected. Welcome to the difference between gross pay and net pay.",
            "Gross pay is the total amount you earned before anything is taken out. If you earn $12 an hour and work 20 hours, your gross pay is $240. It is the number your boss agreed to pay you, but it is not the number that lands in your account.",
            "Net pay, also called take-home pay, is what is left after taxes and other deductions are subtracted. Common deductions include federal income tax, state income tax in many states, Social Security, and Medicare. Older workers may also have health insurance or retirement contributions taken out.",
            "The gap between gross and net can be surprising, so plan your spending around net pay, not gross pay. A simple habit is to wait for your first paycheck, see what percentage you actually kept, and use that number to estimate future checks. That way your budget is built on money you really have.",
          ],
          keyPoints: [
            'Gross pay is everything you earned before deductions.',
            'Net pay (take-home pay) is what actually reaches you after taxes and other withholdings.',
            'Always budget using net pay, not gross pay.',
          ],
          activity:
            "Pick a job you could realistically get, like lifeguarding, babysitting, or working at a restaurant. Write down an hourly rate and how many hours you might work per week. Calculate your weekly gross pay. Then estimate your net pay by assuming about 10 to 20 percent goes to deductions. Write one thing you would do differently knowing your take-home number.",
          check: {
            question: 'You earn $15 an hour and work 10 hours. Your paycheck shows $132. What is your gross pay?',
            options: ['$132', '$150', '$18', '$165'],
            answer: 1,
            explain:
              "Gross pay is hours times rate before deductions: 10 x $15 = $150. The $132 is your net pay after $18 in deductions.",
          },
        },
        {
          slug: 'understanding-tax-withholding',
          title: 'Understanding tax withholding',
          minutes: 10,
          body: [
            "When you start a job, your employer will ask you to fill out a Form W-4. This form tells your employer how much federal income tax to hold back, or withhold, from each paycheck. That money is sent to the government on your behalf throughout the year, so you are not hit with one giant bill later.",
            "Two other taxes show up on almost every paycheck: Social Security and Medicare, often grouped together as FICA. These fund benefits for retirees and health coverage for older Americans. Unlike income tax, they are usually withheld no matter how little you earn.",
            "Here is the part many teens miss: if too much income tax was withheld during the year, you may get some of it back as a refund. Many students with part-time jobs earn little enough that they owe little or no federal income tax, but the only way to get withheld money back is to file a tax return. Income limits and rules change each year, so check the IRS student page for the current details.",
            "At the start of each year, your employer will send you a Form W-2 that shows how much you earned and how much was withheld. Keep it, because you will need it if you file. Filing your own simple return is a great first step toward understanding where your money goes.",
          ],
          keyPoints: [
            'Form W-4 tells your employer how much federal income tax to withhold.',
            'Social Security and Medicare (FICA) are taken from nearly every paycheck.',
            'If too much income tax was withheld, filing a tax return is how you get a refund.',
          ],
          activity:
            "Ask a parent, guardian, or trusted adult if you can look at a blank Form W-4 together (it is available on irs.gov). Read the first section and write down, in your own words, what information it asks for and why your employer needs it. List two questions you would want to ask before filling it out for real.",
          check: {
            question: 'What form tells your employer how much federal income tax to withhold from your pay?',
            options: ['Form W-2', 'Form 1099', 'Form W-4', 'FAFSA'],
            answer: 2,
            explain:
              "You fill out a W-4 when you start a job. The W-2 is what your employer sends you after the year ends showing what you earned and what was withheld.",
          },
          resources: [{ label: 'IRS: tax info for students', href: 'https://www.irs.gov/individuals/students' }],
        },
        {
          slug: 'reading-a-pay-stub',
          title: 'Reading a pay stub',
          minutes: 9,
          body: [
            "Every paycheck comes with a pay stub, either on paper or in an app. It is a receipt for your work, and it contains crucial information that a lot of people never look at. Learning to read it helps you budget and catch mistakes.",
            "Near the top you will find the pay period dates, your hourly rate, and the hours you worked. Check these first. If you worked 22 hours but the stub shows 18, that is real money missing, and it is completely normal to politely ask your manager about it.",
            "Next comes the deductions section, listing each tax and how much was taken out: federal income tax, state tax if your state has one, Social Security, and Medicare. At the bottom is your net pay, the amount actually deposited or printed on your check.",
            "Most stubs also show year-to-date (YTD) totals, which add up everything you have earned and paid in taxes so far this year. YTD numbers are handy for tracking progress toward a savings goal and for checking your W-2 later. Get in the habit of saving your stubs or screenshots for at least the year.",
          ],
          keyPoints: [
            'Check your hours and pay rate on every stub to catch mistakes.',
            'The deductions section shows exactly where the gap between gross and net goes.',
            'Year-to-date totals help you track earnings and match your W-2.',
          ],
          activity:
            "Create a sample pay stub on paper for a made-up job. Include pay period dates, hourly rate, hours worked, gross pay, at least four deductions with amounts, net pay, and year-to-date totals after three paychecks. Trade with a classmate and check each other's math.",
          check: {
            question: 'Your stub shows 16 hours, but you know you worked 20. What is the best move?',
            options: [
              'Ignore it; pay stubs are always right',
              'Quit the job immediately',
              'Politely bring it up with your manager and show your record of hours',
              'Wait until next year and fix it on your taxes',
            ],
            answer: 2,
            explain:
              "Payroll mistakes happen. Keeping your own record of hours and asking calmly is the normal, professional way to get it fixed.",
          },
        },
      ],
    },
    {
      slug: 'teen-budgeting-101',
      title: 'Teen Budgeting 101',
      desc: "Creating a simple budget for a teen's income: allowance, jobs, and birthday money all count.",
      type: 'Worksheet',
      lessons: [
        {
          slug: 'what-is-a-budget',
          title: 'What is a budget?',
          minutes: 7,
          body: [
            "A budget is a plan for your money. It answers a simple question before you spend: where is this money going to go? Without one, it is easy to look at your account at the end of the month and wonder what happened.",
            "Your income is any money coming in. For teens, that includes allowance, paychecks, babysitting or lawn-mowing cash, and birthday or holiday gifts. Expenses are any money going out, from snacks and streaming to a phone bill you help pay.",
            "One popular starting point is the 50/30/20 rule: about 50 percent for needs, 30 percent for wants, and 20 percent for savings. Teens often have fewer needs because family covers housing and food, so you might flip it and save more. The key to a budget is not perfection but consistency and regular tracking.",
            "A budget is not about saying no to everything. It is about deciding ahead of time what matters most to you, whether that is concert tickets, a car fund, or college, and making sure your money gets there first.",
          ],
          keyPoints: [
            'A budget is a plan that tells your money where to go before you spend it.',
            'All money counts as income: allowance, jobs, and gifts.',
            'The 50/30/20 rule is a flexible starting point, not a strict law.',
          ],
          activity:
            "List every source of money you received in the last month and how much each was. Then list everything you remember spending money on. Compare the two totals. Write one sentence about what surprised you.",
          check: {
            question: 'Under the 50/30/20 rule, what is the 20 percent for?',
            options: ['Savings and paying off debt', 'Wants like games and clothes', 'Needs like food and rent', 'Taxes'],
            answer: 0,
            explain: "The 20 percent goes to savings and debt repayment. Needs get about 50 percent and wants about 30 percent.",
          },
          resources: [{ label: 'MyMoney.gov', href: 'https://www.mymoney.gov' }],
        },
        {
          slug: 'fixed-vs-flexible-spending',
          title: 'Fixed vs. flexible spending',
          minutes: 8,
          body: [
            "Not all expenses behave the same way. Fixed expenses are about the same every month, like a phone plan you pay part of, a music subscription, or a gym membership. You can predict them, which makes them easy to plan for.",
            "Flexible expenses, sometimes called variable expenses, change from month to month based on your choices. Eating out with friends, gas for the car, new clothes, and game purchases all fall here. One month you might spend $20, the next $80.",
            "Knowing the difference matters because flexible spending is where you have the most control. When money is tight, you usually cannot change your phone bill tomorrow, but you can skip a couple of fast-food runs. Cutting small, frequent flexible costs can free up money for savings fast.",
            "Fixed costs deserve a second look too. Subscriptions are sneaky because they renew automatically. If you are paying for three streaming services and only watching one, canceling the others is an easy win.",
          ],
          keyPoints: [
            'Fixed expenses stay about the same each month and are easy to predict.',
            'Flexible expenses change with your choices and are easiest to cut.',
            'Review subscriptions regularly because they renew automatically.',
          ],
          activity:
            "Make two columns labeled Fixed and Flexible. Sort at least eight of your own or your family's typical expenses into the columns. Circle two flexible expenses you could reduce next month and estimate how much you would save.",
          check: {
            question: 'Which of these is a flexible expense?',
            options: ['A monthly phone plan', 'A streaming subscription', 'Eating out with friends', 'A yearly car insurance payment'],
            answer: 2,
            explain: "Eating out changes based on your choices each month. The others are set amounts that repeat on a schedule.",
          },
        },
        {
          slug: 'building-your-first-budget',
          title: 'Building your first budget',
          minutes: 12,
          body: [
            "Time to build a real budget. Start with your monthly income. If your income is irregular, like babysitting or gifts, use a low, realistic estimate rather than your best month. It is better to be pleasantly surprised than short.",
            "Next, pay yourself first. Decide on a savings amount and set it aside the moment money comes in, before you spend anything. Even $10 from every paycheck adds up, and it builds the habit that matters most.",
            "Then list your fixed expenses, followed by a spending limit for each flexible category, like food with friends, entertainment, and clothes. Add everything up. If expenses are bigger than income, trim the flexible categories until the numbers balance.",
            "Finally, track it. Use a notes app, a spreadsheet, or a notebook and write down purchases, even small ones. Check in at the end of each week. If you overspend in one category, take it from another instead of from savings. A budget that you adjust is a budget that works.",
          ],
          keyPoints: [
            'Use a realistic, conservative estimate for irregular income.',
            'Pay yourself first by saving before spending.',
            'Track spending weekly and adjust categories instead of dipping into savings.',
          ],
          activity:
            "Fill out a one-month budget worksheet. Row 1: total monthly income. Row 2: savings amount (pay yourself first). Rows 3 and up: fixed expenses, then flexible categories with spending limits. At the bottom, subtract all expenses and savings from income. Your goal is a result of zero or more. Track your real spending against it for the next four weeks.",
          check: {
            question: 'What does "pay yourself first" mean?',
            options: [
              'Buy something fun before paying bills',
              'Ask your employer to pay you early',
              'Spend first and save whatever is left over',
              'Set aside savings as soon as money comes in, before spending',
            ],
            answer: 3,
            explain:
              "Saving first guarantees it happens. Saving whatever is left over usually means saving nothing.",
          },
          resources: [{ label: 'Practice in the Brightside market simulator', href: '/simulator' }],
        },
      ],
    },
    {
      slug: 'credit-the-basics',
      title: 'Credit — The Basics',
      desc: 'What credit is, why it matters, and how the decisions you make now can affect you for years.',
      type: 'Lesson + Quiz',
      lessons: [
        {
          slug: 'what-is-a-credit-score',
          title: 'What is a credit score?',
          minutes: 10,
          body: [
            "Credit means borrowing money now and promising to pay it back later. A credit score is a number that shows lenders how reliable you have been at doing that. The most widely used score, the FICO score, ranges from 300 to 850, and higher is better.",
            "Your score can affect whether you get approved for a car loan, what interest rate you pay, and even whether a landlord will rent you an apartment. Some employers and phone or utility companies also check credit. A strong score can save you thousands of dollars over your life.",
            "FICO scores are built from five main factors. Payment history, whether you pay on time, matters most. Next is amounts owed, especially credit utilization, which is how much of your available credit you are using. The rest are length of credit history, credit mix (the types of accounts you have), and new credit (how many accounts you have opened or applied for recently).",
            "Your score comes from your credit report, a record of your borrowing kept by the credit bureaus. You can get your credit reports for free at AnnualCreditReport.com. Most teens do not have a report yet, and that is normal.",
          ],
          keyPoints: [
            'FICO credit scores range from 300 to 850, and higher is better.',
            'Payment history is the most important factor, followed by amounts owed.',
            'Free credit reports are available at AnnualCreditReport.com.',
          ],
          activity:
            "Draw a pie chart with five slices labeled payment history, amounts owed, length of credit history, credit mix, and new credit. Make payment history and amounts owed the two biggest slices. Next to each slice, write one habit that would help that factor.",
          check: {
            question: 'Which factor has the biggest impact on a FICO credit score?',
            options: ['Payment history', 'Credit mix', 'How much money you earn', 'New credit'],
            answer: 0,
            explain: "Paying on time matters most. Your income is not part of your credit score at all.",
          },
          resources: [{ label: 'AnnualCreditReport.com', href: 'https://www.annualcreditreport.com' }],
        },
        {
          slug: 'good-debt-vs-bad-debt',
          title: 'Good debt vs. bad debt',
          minutes: 9,
          body: [
            "Not all debt is equal. People often describe debt as good or bad depending on what it buys and what it costs. Good debt is borrowing that has the potential to increase your earnings or wealth over time, like a reasonable student loan for a degree that leads to a career.",
            "Bad debt is usually high-interest borrowing for things that lose value quickly or that you could not really afford. Carrying a credit card balance for takeout, clothes, or the latest phone is a classic example. Payday loans, which charge extremely high fees, are among the most expensive kinds of debt.",
            "Even good debt can become a problem if you borrow too much. A student loan is only a smart move if the payments will be manageable on the income you can expect. The label matters less than the question: will this borrowing leave me better off?",
            "Interest is the price of borrowing. If you carry a $500 credit card balance and only make small payments, interest keeps piling on and that $500 purchase can end up costing far more. Paying credit card balances in full each month avoids interest charges entirely.",
          ],
          keyPoints: [
            'Good debt can increase your earning power; bad debt drains money on things that lose value.',
            'Even good debt is risky if the payments will be hard to manage.',
            'Paying credit cards in full each month avoids interest.',
          ],
          activity:
            "Sort these into good debt, bad debt, or it depends, and explain each choice in one sentence: a student loan for community college, a credit card balance for concert tickets, a payday loan, a car loan for a reliable used car you need for work, financing a gaming console over 24 months.",
          check: {
            question: 'Which is usually considered bad debt?',
            options: [
              'A manageable student loan for a career-focused degree',
              'Paying your credit card in full every month',
              'A credit card balance carried month to month for takeout and clothes',
            ],
            answer: 2,
            explain:
              "High-interest debt for things that lose value quickly is the classic example of bad debt. Paying in full each month means you are not carrying debt at all.",
          },
          resources: [{ label: 'Consumer Financial Protection Bureau', href: 'https://www.consumerfinance.gov' }],
        },
        {
          slug: 'building-credit-at-18',
          title: 'Building credit at 18',
          minutes: 10,
          body: [
            "To have a credit score, you need a credit history, and to get credit, lenders want to see history. It sounds like a trap, but there are beginner-friendly ways in. The earlier you start responsibly, the longer your history will be, which helps your score.",
            "One common option is becoming an authorized user on a parent or guardian's credit card. Their account can show up on your report, which helps if they pay on time and keep balances low, but it can hurt if they do not. Another option is a secured credit card, where you put down a deposit that usually becomes your credit limit.",
            "If you are under 21, federal law requires card issuers to see that you have your own income to make payments, or to have a cosigner. Student cards and secured cards are designed for people just starting out. Read the terms carefully and watch for annual fees.",
            "Once you have a card, the rules are simple: use it for small purchases you already budgeted for, pay the full balance on time every month, and keep your balance low compared to your limit. Many people aim to use well under 30 percent of their limit. Setting up automatic payments helps you never miss one.",
          ],
          keyPoints: [
            'Authorized user status and secured cards are common ways to start a credit history.',
            'Under 21, you generally need your own income or a cosigner to get a credit card.',
            'Pay in full, on time, every month, and keep balances low.',
          ],
          activity:
            "Write a personal credit card rulebook with at least four rules you would follow when you get your first card. For each rule, name the credit score factor it protects.",
          check: {
            question: 'You have a secured card with a $300 limit. Which habit best helps build your credit?',
            options: [
              'Max it out each month and pay the minimum',
              'Never use it at all',
              'Open several more cards right away',
              'Make a small purchase each month and pay the full balance on time',
            ],
            answer: 3,
            explain:
              "Small, regular use with full, on-time payments builds a positive payment history and keeps utilization low.",
          },
          resources: [{ label: 'Consumer Financial Protection Bureau', href: 'https://www.consumerfinance.gov' }],
        },
      ],
    },
    {
      slug: 'banking-and-accounts',
      title: 'Banking & Accounts',
      desc: 'Opening your first bank account, understanding checking vs. savings, and avoiding fees.',
      type: 'Interactive',
      lessons: [
        {
          slug: 'checking-vs-savings-accounts',
          title: 'Checking vs. savings accounts',
          minutes: 9,
          body: [
            "A bank account keeps your money safer than a shoebox under your bed. The two most common types are checking and savings accounts, and most people use both. Each one does a different job.",
            "A checking account is for everyday spending. It usually comes with a debit card, lets you pay bills, and is where your paycheck can be deposited directly. You can move money in and out as often as you need.",
            "A savings account is for money you want to keep and grow. It pays interest, which is money the bank pays you for keeping your funds there. Rates on regular savings accounts are often low, while high-yield savings accounts, often at online banks, may pay more. Keeping savings separate also makes it less tempting to spend.",
            "At banks insured by the FDIC, deposits are protected up to $250,000 per depositor, per insured bank, for each ownership category. Credit unions have similar federal insurance through the NCUA. Teens under 18 can usually open a joint or custodial account with a parent or guardian.",
          ],
          keyPoints: [
            'Checking accounts are for everyday spending and bills.',
            'Savings accounts are for money you want to keep and grow with interest.',
            'FDIC insurance covers deposits up to $250,000 per depositor, per insured bank, per ownership category.',
          ],
          activity:
            "With a parent or guardian, compare a teen checking account and a savings account at two local banks or credit unions. For each, write down the minimum deposit, monthly fees, interest rate, and age requirements. Decide which you would choose and explain why.",
          check: {
            question: 'What is the main purpose of a savings account?',
            options: [
              'Keeping money you want to hold onto and earning interest',
              'Making lots of daily purchases with a debit card',
              'Borrowing money from the bank',
            ],
            answer: 0,
            explain:
              "Savings accounts are for storing money and earning interest. Checking accounts handle everyday spending.",
          },
          resources: [{ label: 'FDIC', href: 'https://www.fdic.gov' }],
        },
        {
          slug: 'how-to-avoid-bank-fees',
          title: 'How to avoid bank fees',
          minutes: 8,
          body: [
            "Banks make money in part by charging fees, and those fees can quietly eat your balance. A $5 monthly maintenance fee might not sound like much, but that is $60 a year for doing nothing. The good news is that most fees are avoidable.",
            "Monthly maintenance fees are often waived if you keep a minimum balance, set up direct deposit, or are a student. Many banks and credit unions offer free accounts for teens and students. Ask about this before you open an account.",
            "Overdraft fees happen when you spend more than you have. The bank may cover the purchase and then charge you a fee, which can turn a $4 coffee into a very expensive drink. You can often opt out of overdraft coverage on debit card purchases, so the card is simply declined instead.",
            "ATM fees are another common drain. Using an ATM outside your bank's network can trigger a fee from both your bank and the ATM owner. Use your bank's app to find in-network ATMs, and check your balance before you spend.",
          ],
          keyPoints: [
            'Look for free student or teen accounts with no monthly fee.',
            'Track your balance and consider opting out of overdraft coverage.',
            "Use your bank's in-network ATMs to avoid ATM fees.",
          ],
          activity:
            "Find the fee schedule for a bank or credit union account (ask an adult or look on the bank's website). List every fee you can find and next to each one, write how you would avoid it.",
          check: {
            question: 'You have $10 in checking and swipe your debit card for $15. What might happen if you have overdraft coverage?',
            options: [
              'The purchase is declined and nothing else happens',
              'The bank covers it and may charge you an overdraft fee',
              'The bank gives you the extra $5 for free',
              'Your savings account automatically closes',
            ],
            answer: 1,
            explain:
              "With overdraft coverage, the bank may pay the purchase and charge a fee. Opting out usually means the card is declined instead.",
          },
          resources: [{ label: 'Consumer Financial Protection Bureau', href: 'https://www.consumerfinance.gov' }],
        },
        {
          slug: 'digital-banking-and-apps',
          title: 'Digital banking & apps',
          minutes: 8,
          body: [
            "Most banking now happens on your phone. Banking apps let you check your balance, deposit checks by snapping a photo, transfer money between checking and savings, and set up alerts. Used well, they make managing money easier than ever.",
            "Alerts are one of the most useful features. You can get a notification when your balance drops below a certain amount, when a large purchase goes through, or when your paycheck arrives. That helps you avoid overdrafts and spot suspicious activity fast.",
            "Peer-to-peer payment apps make it easy to split a pizza or pay a friend back. Treat those payments like cash: once you send money, it can be very hard to get it back. Only send money to people you know and double-check the name before you hit send.",
            "Protect your accounts. Use a strong, unique password, turn on two-factor authentication, and never share login codes with anyone, even someone who claims to be from your bank. Scammers often pose as banks or friends, so if a message feels urgent or strange, contact your bank directly.",
          ],
          keyPoints: [
            'Banking apps let you track balances, deposit checks, and move money quickly.',
            'Set alerts for low balances and large purchases.',
            'Treat payment app transfers like cash and never share login codes.',
          ],
          activity:
            "Design a set of three alerts you would turn on in a banking app. For each one, explain what it would warn you about and how it could save you money or protect your account.",
          check: {
            question: 'You get a text from "your bank" asking for the code they just sent you. What should you do?',
            options: [
              'Reply with the code so they can verify you',
              'Forward the code to a friend to check it',
              'Do not share it; contact your bank using the number on its website or card',
            ],
            answer: 2,
            explain:
              "Real banks will not ask you to share a login code. Contact the bank directly using a number you trust.",
          },
          resources: [{ label: 'Federal Trade Commission', href: 'https://www.ftc.gov' }],
        },
      ],
    },
    {
      slug: 'college-and-money',
      title: 'College & Money',
      desc: 'FAFSA, scholarships, student loans, and how to avoid graduating with crushing debt.',
      type: 'Guide + Worksheet',
      lessons: [
        {
          slug: 'filling-out-fafsa',
          title: 'Filling out FAFSA',
          minutes: 11,
          body: [
            "The FAFSA, or Free Application for Federal Student Aid, is the form that unlocks federal grants, work-study, and federal student loans. Many states and colleges also use it to award their own aid. As the name says, it is free to file at studentaid.gov, so never pay a website to submit it for you.",
            "Before you start, you and any required contributors, usually a parent or guardian, will each need a StudentAid.gov account. You will also need information like Social Security numbers and tax information. The form uses this to estimate how much aid you may qualify for.",
            "Timing matters. The FAFSA opens for each school year ahead of time, and some state and college aid is limited or awarded first come, first served. Deadlines vary by state and school, so look up the dates for every college on your list and file as early as you can.",
            "After you submit, you will receive a summary of your information, and colleges that accept you will send financial aid offers. Compare offers carefully, separating free money like grants and scholarships from loans you must repay. If your family situation changes, you can contact a college's financial aid office to ask about a review.",
          ],
          keyPoints: [
            'The FAFSA is free to file at studentaid.gov.',
            'It unlocks federal grants, work-study, and loans, plus many state and college awards.',
            'Deadlines vary by state and school, so file as early as possible.',
          ],
          activity:
            "Make a FAFSA checklist for your family. List the accounts and documents you will need, and create a table of three colleges you are interested in with a column for each school's financial aid deadline. Look up the real deadlines on each college's website.",
          check: {
            question: 'How much does it cost to submit the FAFSA at studentaid.gov?',
            options: ['$25', 'It depends on your income', 'It is free', '$100 per college'],
            answer: 2,
            explain:
              "The FAFSA is the Free Application for Federal Student Aid. Filing it at studentaid.gov costs nothing.",
          },
          resources: [{ label: 'Federal Student Aid', href: 'https://studentaid.gov' }],
        },
        {
          slug: 'scholarships-vs-loans',
          title: 'Scholarships vs. loans',
          minutes: 9,
          body: [
            "College aid comes in two very different forms: money you keep and money you pay back. Scholarships and grants are gift aid, meaning you do not repay them. Loans are borrowed money that you must repay later, with interest.",
            "Scholarships can be based on grades, talents, community service, your intended major, your background, or where you live. Local scholarships from community groups, employers, and businesses often have fewer applicants, so your odds can be better. Grants, like the federal Pell Grant, are usually based on financial need.",
            "Applying for scholarships is a lot like a part-time job that pays well. A few hours writing an essay could be worth hundreds or thousands of dollars. Keep a reusable personal essay and a list of accomplishments so each new application goes faster.",
            "Be cautious of scams. Legitimate scholarships do not charge application fees or ask for your bank account to hold an award. A good rule is to use up free money first, then federal student loans if needed, and to treat private loans as a last resort after comparing terms carefully.",
          ],
          keyPoints: [
            'Scholarships and grants are free money; loans must be repaid with interest.',
            'Local scholarships often have less competition.',
            'Real scholarships never charge you a fee to apply.',
          ],
          activity:
            "Find three scholarships you could apply for, including at least one local one. Record the name, award amount, eligibility, deadline, and what the application requires. Then estimate how many hours each would take and the dollars per hour if you won.",
          check: {
            question: 'A website promises you a guaranteed scholarship if you pay a $50 processing fee. What is it most likely?',
            options: [
              'A great deal',
              'A federal student loan',
              'A required step for all scholarships',
              'A scam',
            ],
            answer: 3,
            explain:
              "Legitimate scholarships do not charge fees or guarantee awards. Paying to win free money is a classic scam.",
          },
          resources: [
            { label: 'Federal Student Aid', href: 'https://studentaid.gov' },
            { label: 'Federal Trade Commission', href: 'https://www.ftc.gov' },
          ],
        },
        {
          slug: 'understanding-student-loan-interest',
          title: 'Understanding student loan interest',
          minutes: 12,
          body: [
            "Interest is the cost of borrowing. With a student loan, you borrow an amount called the principal and pay interest on top of it until the loan is paid off. The longer it takes to repay and the higher the rate, the more you pay overall.",
            "Federal student loan interest rates are set each year and stay fixed for the life of that loan. Private student loans come from banks and other lenders, and their rates can be fixed or variable and often depend on your credit or a cosigner's credit. Federal loans also offer protections, like income-driven repayment options, that private loans usually do not.",
            "There are two main types of federal loans for undergraduates. With subsidized loans, available to students with financial need, the government pays the interest while you are in school at least half-time. With unsubsidized loans, interest starts building from the moment the money is paid out, even while you are in class.",
            "Unpaid interest can be added to your principal, a process called capitalization, and then you pay interest on the interest. A smart rule of thumb is to try to keep your total borrowing below what you expect to earn in your first year after graduating. Borrow only what you need, not the maximum you are offered.",
          ],
          keyPoints: [
            'Federal student loan rates are set each year and are fixed for the life of the loan.',
            'Subsidized loans do not build interest while you are in school at least half-time; unsubsidized loans do.',
            'Borrow only what you need and compare total debt to your expected starting salary.',
          ],
          activity:
            "Pick a career you are interested in and look up its typical starting salary. Then estimate the total cost of the school you would attend after grants and scholarships. Write how much you might need to borrow and whether that amount is below your expected first-year salary. List two ways you could reduce the amount you borrow.",
          check: {
            question: 'Which loan does NOT build interest while you are enrolled in school at least half-time?',
            options: [
              'Direct Unsubsidized Loan',
              'Private student loan',
              'Credit card',
              'Direct Subsidized Loan',
            ],
            answer: 3,
            explain:
              "For subsidized federal loans, the government pays the interest while you are in school at least half-time. Unsubsidized and private loans build interest right away.",
          },
          resources: [{ label: 'Federal Student Aid', href: 'https://studentaid.gov' }],
        },
      ],
    },
    {
      slug: 'smart-shopping',
      title: 'Smart Shopping',
      desc: 'Comparison shopping, avoiding impulse buys, and understanding marketing tricks designed to separate you from your money.',
      type: 'Activity',
      lessons: [
        {
          slug: 'how-advertising-works',
          title: 'How advertising works',
          minutes: 8,
          body: [
            "Companies spend enormous amounts of money to get your attention, and teens are one of their favorite audiences. Ads are designed by professionals to make you feel something, whether that is excitement, fear of missing out, or the sense that everyone else already has the thing.",
            "Some tricks are easy to spot once you know them. Limited-time countdowns and \"only 3 left\" messages create urgency so you buy before thinking. Prices like $49.99 feel much cheaper than $50. \"Buy one, get one 50 percent off\" gets you to buy two things when you came for one.",
            "Social media adds another layer. Influencers may be paid to promote products, and their posts can look like honest recommendations. Paid partnerships are supposed to be disclosed with labels like \"ad\" or \"sponsored,\" so look for them, and remember that algorithms show you more of whatever you linger on.",
            "Understanding these tactics does not mean you can never buy anything. It means you get to decide on purpose. Before you buy, ask yourself: do I actually want this, or did an ad just make me feel like I need it?",
          ],
          keyPoints: [
            'Ads are designed to trigger emotions like urgency and fear of missing out.',
            'Influencer posts may be paid ads, so look for "ad" or "sponsored" labels.',
            'Recognizing marketing tricks lets you buy on purpose, not on impulse.',
          ],
          activity:
            "For one day, keep an ad journal. Write down five ads you notice, where you saw them, the product, and which trick each one used (urgency, social proof, influencer, price ending in .99, bundle deal, or something else). Rate how tempted you were from 1 to 5.",
          check: {
            question: 'An online store shows a timer saying "Sale ends in 9:59!" What tactic is this?',
            options: ['Comparison shopping', 'Creating urgency', 'Price matching', 'A warranty'],
            answer: 1,
            explain:
              "Countdown timers push you to buy before you have time to think it over. That is a classic urgency tactic.",
          },
          resources: [{ label: 'Federal Trade Commission', href: 'https://www.ftc.gov' }],
        },
        {
          slug: 'comparison-shopping-strategies',
          title: 'Comparison shopping strategies',
          minutes: 9,
          body: [
            "Being a smart shopper means researching before you buy, comparing prices, and thinking about long-term value. The same pair of sneakers can have very different prices at different stores and websites, sometimes on the same day.",
            "Start by checking at least three places. Compare the total price, including shipping, taxes, and fees, not just the sticker price. A deal with free shipping can beat a lower price with expensive shipping.",
            "Price is not the only thing that matters. Read reviews from multiple sources, check the return policy, and look at warranties. A $40 pair of headphones that breaks in two months costs more in the long run than a $70 pair that lasts three years.",
            "For bigger purchases like a phone or a phone plan, compare the total cost over time. A phone advertised at a low monthly payment can lock you into a long contract, and the total can add up to more than buying it outright. Always multiply the monthly price by the number of months.",
          ],
          keyPoints: [
            'Compare at least three sellers using the total price, including shipping and fees.',
            'Check reviews, return policies, and warranties, not just price.',
            'For monthly payments, multiply by the number of months to see the real cost.',
          ],
          activity:
            "Choose something you actually want, like sneakers, earbuds, or a video game. Find it at three different sellers. Make a table with columns for price, shipping, tax or fees, total cost, return policy, and review rating. Circle the best overall value and explain why it is not necessarily the cheapest.",
          check: {
            question: 'A phone costs $30 a month for 24 months. What is the total cost?',
            options: ['$30', '$240', '$720', '$540'],
            answer: 2,
            explain: "$30 x 24 months = $720. Low monthly payments can hide a big total.",
          },
        },
        {
          slug: 'the-24-hour-rule',
          title: 'The 24-hour rule',
          minutes: 6,
          body: [
            "Impulse buys are purchases you did not plan to make. They usually happen fast: you see it, you want it, you tap buy. Later, the excitement fades and you are left with something you did not really need and less money for things you do.",
            "The 24-hour rule is a simple fix. When you want to buy something that was not in your plan, wait 24 hours before buying it. For bigger purchases, some people wait a week or even 30 days.",
            "Waiting works because it lets the emotional rush settle so you can think clearly. Often you will realize you do not want it as much as you thought. If you still want it after a day and it fits your budget, go ahead and buy it without guilt.",
            "You can make the rule easier to follow. Remove saved cards from shopping apps, unsubscribe from store emails, and add items to a wish list instead of a cart. Every time you skip an impulse buy, consider moving that money into savings so you can see your progress grow.",
          ],
          keyPoints: [
            'Impulse buys are unplanned purchases driven by emotion.',
            'Waiting 24 hours before an unplanned purchase helps you decide clearly.',
            'Removing saved cards and store emails reduces temptation.',
          ],
          activity:
            "Try the 24-hour rule for two weeks. Each time you want to buy something unplanned, write down the item, the price, and the date. After 24 hours, record whether you still wanted it. At the end, add up how much money you kept by skipping purchases.",
          check: {
            question: 'What is the main goal of the 24-hour rule?',
            options: [
              'To give the emotional rush time to fade so you can decide clearly',
              'To never buy anything fun',
              'To wait for the price to always drop',
            ],
            answer: 0,
            explain:
              "The rule is not about banning purchases. It gives you time to decide if you truly want the item and whether it fits your budget.",
          },
        },
      ],
    },
  ],
};
