// Keep non-operating income separate from sales throughout Financial Reports,
// the Dashboard, retained earnings, and executive reporting.
export const OTHER_INCOME_TYPE='Other Income';
export const OTHER_INCOME_ACCOUNT_CODE='8000';
export const OTHER_INCOME_ACCOUNT_NAME='Non-Operating Income';
export const OTHER_INCOME_ACCOUNT={
 code:OTHER_INCOME_ACCOUNT_CODE,name:OTHER_INCOME_ACCOUNT_NAME,
 type:OTHER_INCOME_TYPE,isCogs:false,
};
export const isOtherIncomeType=type=>type===OTHER_INCOME_TYPE;
export const isIncomeType=type=>type==='Revenue'||isOtherIncomeType(type);
export function pnlWithOtherIncome({
 sales=0,cogs=0,operatingExpenses=0,otherIncome=0,
}={}){
 const numeric=value=>Number(value)||0;
 const totalSales=numeric(sales);
 const totalCogs=numeric(cogs);
 const totalOperatingExpenses=numeric(operatingExpenses);
 const totalOtherIncome=numeric(otherIncome);
 const grossProfit=totalSales-totalCogs;
 const operatingIncome=grossProfit-totalOperatingExpenses;
 return {
  totalSales,totalCogs,totalOperatingExpenses,totalOtherIncome,grossProfit,
  operatingIncome,netIncome:operatingIncome+totalOtherIncome,
 };
}
