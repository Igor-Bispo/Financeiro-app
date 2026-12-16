export async function render(container){
 const {renderAnalytics}=await import('@js/ui/AnalyticsPage.js');
 container.innerHTML=''; await renderAnalytics(container);
}
