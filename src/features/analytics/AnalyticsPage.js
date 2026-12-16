export async function render(container){
 const mod=await import('@js/ui/AnalyticsPage.js');
 container.innerHTML='';
 if(mod.AnalyticsPage&&mod.AnalyticsPage.render){const budgetId=window?.appState?.currentBudget?.id;const page=await mod.AnalyticsPage.render(budgetId);container.appendChild(page);return;}
 await mod.renderAnalytics(container);
}
