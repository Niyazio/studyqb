/* StudyQB exam question bank (server-side only — never sent to browsers with answers).
   Each question: q = question, a = the correct answer, w = wrong answers.
   Every exam draws EXAM_SIZE questions at random and shuffles both questions and options. */
module.exports = [
  // Accounting basics
  { q: 'Which equation must always stay in balance?', a: 'Assets = Liabilities + Equity', w: ['Assets = Income − Expenses', 'Liabilities = Assets + Equity', 'Equity = Income + Liabilities'] },
  { q: 'Which of these increases with a DEBIT?', a: 'An expense account', w: ['An income account', 'A liability account', "The owner's capital account"] },
  { q: 'Which of these increases with a CREDIT?', a: 'Service revenue', w: ['Bank account', 'Rent expense', 'Inventory asset'] },
  { q: 'In every journal entry, total debits must…', a: 'Equal total credits', w: ['Be greater than total credits', 'Be less than total credits', 'Equal the bank balance'] },
  { q: 'Accounts Receivable is…', a: 'Money customers owe the business', w: ['Money the business owes suppliers', 'Cash in the bank', 'Profit for the year'] },
  { q: 'Accounts Payable is…', a: 'Money the business owes suppliers', w: ['Money customers owe the business', 'Money paid to the owner', 'Total sales for the month'] },
  { q: 'Under accrual accounting, income is recorded when…', a: 'It is earned', w: ['The cash is received', 'The bank statement arrives', 'The year ends'] },
  { q: 'Which report shows whether the business made a profit for a period?', a: 'Profit and Loss', w: ['Balance Sheet', 'Trial Balance', 'A/P Ageing'] },
  { q: 'Which report shows what the business owns and owes on a date?', a: 'Balance Sheet', w: ['Profit and Loss', 'Sales by Customer', 'Audit Log'] },
  { q: 'A Trial Balance is mainly used to check that…', a: 'Total debits equal total credits', w: ['Customers have paid on time', 'GST has been filed', 'Inventory is counted'] },
  { q: 'Depreciation is recorded as…', a: 'Debit Depreciation Expense, Credit Accumulated Depreciation', w: ['Debit Bank, Credit Equipment', 'Debit Equipment, Credit Bank', 'Debit Accumulated Depreciation, Credit Income'] },
  { q: 'Retained earnings are…', a: 'Profits from earlier periods kept in the business', w: ['Cash held in the savings account', 'Money owed to the tax office', 'Sales not yet invoiced'] },
  { q: 'Cost of Goods Sold represents…', a: 'What the goods you sold cost you to buy', w: ['The selling price of the goods', 'Delivery charges paid by customers', 'The value of unsold stock'] },
  { q: 'Which account type is "Bank Loan" (repayable over several years)?', a: 'Long-term liability', w: ['Current asset', 'Income', 'Equity'] },
  { q: "Owner's drawings…", a: "Reduce the owner's equity", w: ['Are a business expense', 'Increase income', 'Increase liabilities'] },
  // Sales workflow
  { q: 'A customer asks for a price before agreeing to the work. What do you create?', a: 'A quote', w: ['An invoice', 'A sales receipt', 'A credit note'] },
  { q: 'Does saving a quote change any account balance?', a: 'No — it is a non-posting document', w: ['Yes — it increases Accounts Receivable', 'Yes — it increases income', 'Yes — it increases the bank balance'] },
  { q: 'Which entry does an invoice create (ignoring tax)?', a: 'Debit Accounts Receivable, Credit Income', w: ['Debit Bank, Credit Income', 'Debit Income, Credit Accounts Receivable', 'Debit Accounts Payable, Credit Bank'] },
  { q: 'A customer pays at the time of sale. Which transaction should you use?', a: 'Sales receipt', w: ['Invoice', 'Quote', 'Bill'] },
  { q: 'Why record customer payments into Undeposited Funds?', a: 'So several payments can be grouped into one bank deposit that matches the statement', w: ['To hide them from reports', 'Because it is required for GST', 'So the invoice stays open'] },
  { q: 'When you make a bank deposit of Undeposited Funds, the entry is…', a: 'Debit Bank, Credit Undeposited Funds', w: ['Debit Undeposited Funds, Credit Bank', 'Debit Income, Credit Bank', 'Debit Accounts Receivable, Credit Bank'] },
  { q: 'Goods are returned after you invoiced the customer. What do you create?', a: 'A credit note', w: ['A new invoice', 'A purchase order', 'A journal entry to the bank'] },
  { q: 'An invoice is past its due date and unpaid. Its status is…', a: 'Overdue', w: ['Paid', 'Deposited', 'Converted'] },
  { q: 'Which report shows unpaid invoices grouped by how late they are?', a: 'A/R Ageing Summary', w: ['A/P Ageing Summary', 'General Ledger', 'Inventory Valuation'] },
  // Purchases workflow
  { q: 'A supplier bill arrives that you will pay next month. What do you record now?', a: 'A bill', w: ['An expense', 'A cheque', 'A deposit'] },
  { q: 'Which entry does paying a bill create?', a: 'Debit Accounts Payable, Credit Bank', w: ['Debit Expense, Credit Bank', 'Debit Bank, Credit Accounts Payable', 'Debit Accounts Payable, Credit Income'] },
  { q: 'You paid for fuel immediately with the business card. What do you record?', a: 'An expense paid from the credit card account', w: ['A bill', 'A purchase order', 'An invoice'] },
  { q: 'Does a purchase order affect the books when it is saved?', a: 'No — it is only a request to the supplier', w: ['Yes — it increases Accounts Payable', 'Yes — it increases Inventory', 'Yes — it reduces the bank'] },
  { q: 'Goods arrive before the supplier bill. Which transaction records them?', a: 'An item receipt', w: ['A credit note', 'A sales receipt', 'A transfer'] },
  { q: 'Selling an inventory item also records…', a: 'Debit Cost of Goods Sold, Credit Inventory Asset', w: ['Debit Inventory Asset, Credit Cost of Goods Sold', 'Debit Bank, Credit Inventory Asset', 'No extra entry'] },
  // Banking
  { q: 'In Bank transactions, a green "Match" means…', a: 'The bank line matches a transaction already recorded', w: ['The bank line is a duplicate to delete', 'StudyQB will create a new expense', 'The line belongs to a different bank'] },
  { q: 'What is a bank rule for?', a: 'Recognising repeating bank lines and suggesting the payee and category', w: ['Locking the bank account', 'Calculating interest', 'Reconciling automatically every day'] },
  { q: 'Moving money from the cheque account to the savings account is recorded as…', a: 'A transfer', w: ['An expense', 'Income', 'A journal to equity'] },
  { q: 'A reconciliation is finished correctly when the difference is…', a: '0.00', w: ['Equal to the bank balance', 'Equal to the opening balance', 'Positive'] },
  { q: 'Which is a common cause of a reconciliation difference?', a: 'A transaction missing or recorded twice in the books', w: ['Too many customers', 'Using dark mode', 'A long company name'] },
  // Payroll / tax
  { q: 'In a pay run, tax withheld from employees is credited to…', a: 'A liability (PAYG Withholding Payable)', w: ['Wages expense', 'Income', 'The bank account'] },
  { q: 'Employer super/retirement contributions are…', a: 'An extra cost on top of gross wages', w: ['Deducted from net pay', 'Income for the business', 'Not recorded'] },
  { q: 'GST collected on sales is recorded as…', a: 'A liability owed to the government', w: ['Income', 'An expense', 'Equity'] },
  { q: 'Paying the GST balance to the tax office is recorded as…', a: 'Debit GST Payable, Credit Bank', w: ['Debit Bank, Credit GST Payable', 'Debit GST Expense, Credit Income', 'Debit Income, Credit Bank'] },
  { q: 'A receipt for 110 includes 10% GST. The expense amount (excluding GST) is…', a: '100', w: ['110', '99', '121'] },
  // StudyQB software
  { q: 'Where in StudyQB can you see the debits and credits a form will create?', a: 'The "Behind the scenes" section on the form', w: ['The Learn page only', 'The Audit log', 'The Download page'] },
  { q: 'Which StudyQB tool records who added, changed or deleted each transaction?', a: 'Audit log', w: ['Bank rules', 'Recurring transactions', 'Customise'] },
  { q: 'To repeat a monthly rent bill automatically, you use…', a: 'Make recurring', w: ['Save and new', 'Print or preview', 'Back up company'] },
  { q: 'How do you move a practice company to another computer?', a: '⚙ → Back up company, then Restore company on the other computer', w: ['Email the invoice PDF', 'Export the Trial Balance', 'It moves automatically'] },
  { q: 'What does setting a closing date do?', a: 'Stops changes to transactions on or before that date', w: ['Deletes old transactions', 'Ends your StudyQB plan', 'Hides reports'] },
  { q: 'Which button opens every area of StudyQB grouped by topic?', a: 'Apps', w: ['Bookmarks', 'Feed', 'Customise'] },
];
