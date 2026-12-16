// features/notifications/NotificationService.js
import { eventBus } from '@core/events/eventBus.js';

// Função para enviar notificação de nova transação
export async function sendTransactionNotification(budgetId, senderUid, transactionData) {
  try {
    // Buscar informaçÃµes do orçamento via repo
    const { serverTimestamp } = await import('firebase/firestore');
    const { getById: getBudgetById } = await import('@data/repositories/budgetsRepo.js');
    const budgetData = await getBudgetById(budgetId);

    if (!budgetData) {
      console.log('Orçamento não encontrado para notificação');
      return;
    }

    // Verificar se é um orçamento compartilhado
    if (!budgetData.usuariosPermitidos || budgetData.usuariosPermitidos.length === 0) {
      console.log('Orçamento não compartilhado, não enviando notificação');
      return;
    }

    // Buscar informaçÃµes do usuÃ¡rio que adicionou a transação
    const senderInfo = await getUserInfo(senderUid);
    const senderName = senderInfo?.displayName || senderInfo?.email || 'UsuÃ¡rio';

    // Buscar categoria da transação
    let categoriaNome = 'Sem categoria';
    let categoriaTipo = null;
    let categoriaLimite = null;
    if (transactionData.categoriaId) {
      const { getById: getCategoryById } = await import('@data/repositories/categoriesRepo.js');
      const categoria = await getCategoryById(transactionData.categoriaId);
      if (categoria) {
        categoriaNome = categoria.nome;
        categoriaTipo = categoria.tipo ?? null;
        categoriaLimite = categoria.limite ?? null;
      }
    }

    // Preparar dados da notificação
    const notificationData = {
      budgetId,
      budgetName: budgetData.nome || 'Orçamento',
      senderUid,
      senderName,
      transactionId: transactionData.id,
      transactionDescricao: transactionData.descricao,
      transactionValor: transactionData.valor,
      transactionCategoria: categoriaNome,
      transactionTipo: transactionData.tipo || 'despesa',
      transactionCategoriaTipo: categoriaTipo,
      transactionCategoriaLimite: categoriaLimite,
      recorrenteId: transactionData.recorrenteId ?? null,
      recorrenteParcelaAtual: transactionData.recorrenteParcelaAtual ?? null,
      recorrenteParcelasTotal: transactionData.recorrenteParcelasTotal ?? null,
      createdAt: serverTimestamp(),
      read: false,
      type: 'new_transaction'
    };

    // Enviar notificação para todos os usuÃ¡rios do orçamento
    const rawRecipients = [...(budgetData.usuariosPermitidos || [])];
    if (budgetData.criadoPor && !rawRecipients.includes(budgetData.criadoPor)) {
      rawRecipients.push(budgetData.criadoPor);
    }
    const recipients = rawRecipients.filter((uid, idx) => !!uid && rawRecipients.indexOf(uid) === idx && uid !== senderUid);

    const { create: createNotification } = await import('@data/repositories/notificationsRepo.js');
    const notificationPromises = recipients.map(async (recipientUid) => {
      try {
        await createNotification({ ...notificationData, recipientUid });
        console.log(`ðŸ“§ Notificação enviada para usuÃ¡rio: ${recipientUid}`);
      } catch (error) {
        console.error(`Erro ao enviar notificação para ${recipientUid}:`, error);
      }
    });

    await Promise.all(notificationPromises);
    console.log('âœ… NotificaçÃµes enviadas com sucesso');
  } catch (error) {
    console.error('Erro ao enviar notificaçÃµes:', error);
  }
}

// Função para enviar notificação de exclusão de transação
export async function sendTransactionDeletedNotification(budgetId, senderUid, transactionData) {
  try {
    const { serverTimestamp } = await import('firebase/firestore');
    const { getById: getBudgetById } = await import('@data/repositories/budgetsRepo.js');
    const budgetData = await getBudgetById(budgetId);

    if (!budgetData) {
      console.log('Orçamento não encontrado para notificação de exclusão');
      return;
    }

    // Verificar se é um orçamento compartilhado
    if (!budgetData.usuariosPermitidos || budgetData.usuariosPermitidos.length === 0) {
      console.log('Orçamento não compartilhado, não enviando notificação de exclusão');
      return;
    }

    // Buscar informaçÃµes do usuÃ¡rio que excluiu a transação
    const senderInfo = await getUserInfo(senderUid);
    const senderName = senderInfo?.displayName || senderInfo?.email || 'UsuÃ¡rio';

    // Buscar categoria da transação
    let categoriaNome = 'Sem categoria';
    let categoriaTipo = null;
    let categoriaLimite = null;
    if (transactionData?.categoriaId) {
      const { getById: getCategoryById } = await import('@data/repositories/categoriesRepo.js');
      const categoria = await getCategoryById(transactionData.categoriaId);
      if (categoria) {
        categoriaNome = categoria.nome;
        categoriaTipo = categoria.tipo ?? null;
        categoriaLimite = categoria.limite ?? null;
      }
    }

    // Preparar dados da notificação
    const notificationData = {
      budgetId,
      budgetName: budgetData.nome || 'Orçamento',
      senderUid,
      senderName,
      transactionId: transactionData?.id,
      transactionDescricao: transactionData?.descricao,
      transactionValor: transactionData?.valor,
      transactionCategoria: categoriaNome,
      transactionTipo: transactionData?.tipo || 'despesa',
      transactionCategoriaTipo: categoriaTipo,
      transactionCategoriaLimite: categoriaLimite,
      createdAt: serverTimestamp(),
      read: false,
      type: 'deleted_transaction'
    };

    // Enviar notificação para todos os usuÃ¡rios do orçamento
    const rawRecipients = [...(budgetData.usuariosPermitidos || [])];
    if (budgetData.criadoPor && !rawRecipients.includes(budgetData.criadoPor)) {
      rawRecipients.push(budgetData.criadoPor);
    }
    const recipients = rawRecipients.filter((uid, idx) => !!uid && rawRecipients.indexOf(uid) === idx && uid !== senderUid);

    const { create: createNotification } = await import('@data/repositories/notificationsRepo.js');
    const notificationPromises = recipients.map(async (recipientUid) => {
      try {
        await createNotification({ ...notificationData, recipientUid });
        console.log(`ðŸ“§ Notificação de exclusão enviada para usuÃ¡rio: ${recipientUid}`);
      } catch (error) {
        console.error(`Erro ao enviar notificação de exclusão para ${recipientUid}:`, error);
      }
    });

    await Promise.all(notificationPromises);
    console.log('âœ… NotificaçÃµes de exclusão enviadas com sucesso');
  } catch (error) {
    console.error('Erro ao enviar notificaçÃµes de exclusão:', error);
  }
}

// Função para enviar notificação de atualização de transação
export async function sendTransactionUpdatedNotification(budgetId, senderUid, transactionData) {
  try {
    const { serverTimestamp } = await import('firebase/firestore');
    const { getById: getBudgetById } = await import('@data/repositories/budgetsRepo.js');
    const budgetData = await getBudgetById(budgetId);

    if (!budgetData) { return; }
    if (!budgetData.usuariosPermitidos || budgetData.usuariosPermitidos.length === 0) { return; }

    const senderInfo = await getUserInfo(senderUid);
    const senderName = senderInfo?.displayName || senderInfo?.email || 'UsuÃ¡rio';

    let categoriaNome = 'Sem categoria';
    let categoriaTipo = null;
    let categoriaLimite = null;
    let prevCategoriaNome = null;
    if (transactionData?.categoriaId) {
      const { getById: getCategoryById } = await import('@data/repositories/categoriesRepo.js');
      const categoria = await getCategoryById(transactionData.categoriaId);
      if (categoria) {
        categoriaNome = categoria.nome;
        categoriaTipo = categoria.tipo ?? null;
        categoriaLimite = categoria.limite ?? null;
      }
    }
    if (transactionData?.prev?.categoriaId) {
      try {
        const { getById: getCategoryById } = await import('@data/repositories/categoriesRepo.js');
        const catPrev = await getCategoryById(transactionData.prev.categoriaId);
        if (catPrev?.nome) { prevCategoriaNome = catPrev.nome; }
      } catch {}
    }

    // Normaliza conjunto de mudanças se vier do caller
    const changes = {};
    const cs = transactionData?.changeSet || {};
    if (cs.valor && (cs.valor.from !== cs.valor.to)) {
      changes.valor = { from: cs.valor.from, to: cs.valor.to };
    }
    if (cs.descricao && (cs.descricao.from !== cs.descricao.to)) {
      changes.descricao = { from: cs.descricao.from, to: cs.descricao.to };
    }
    if (cs.tipo && (cs.tipo.from !== cs.tipo.to)) {
      changes.tipo = { from: cs.tipo.from, to: cs.tipo.to };
    }
    if (cs.categoriaId && (cs.categoriaId.from !== cs.categoriaId.to)) {
      changes.categoria = { from: prevCategoriaNome || transactionData.prev?.categoriaId || null, to: categoriaNome || cs.categoriaId.to };
    }

    const notificationData = {
      budgetId,
      budgetName: budgetData.nome || 'Orçamento',
      senderUid,
      senderName,
      transactionId: transactionData?.id,
      transactionDescricao: transactionData?.descricao,
      transactionValor: transactionData?.valor,
      transactionCategoria: categoriaNome,
      transactionTipo: transactionData?.tipo || 'despesa',
      transactionCategoriaTipo: categoriaTipo,
      transactionCategoriaLimite: categoriaLimite,
      changes,
      // snapshot anterior resumido para render opcional
      prev: transactionData?.prev ? {
        descricao: transactionData.prev.descricao ?? null,
        valor: transactionData.prev.valor ?? null,
        categoria: prevCategoriaNome ?? null,
        tipo: transactionData.prev.tipo ?? null,
      } : null,
      createdAt: serverTimestamp(),
      read: false,
      type: 'updated_transaction'
    };

    const rawRecipients = [...(budgetData.usuariosPermitidos || [])];
    if (budgetData.criadoPor && !rawRecipients.includes(budgetData.criadoPor)) {
      rawRecipients.push(budgetData.criadoPor);
    }
    const recipients = rawRecipients.filter((uid, idx) => !!uid && rawRecipients.indexOf(uid) === idx && uid !== senderUid);

    const { create: createNotification } = await import('@data/repositories/notificationsRepo.js');
    await Promise.all(recipients.map(async (recipientUid) => {
      try {
        await createNotification({ ...notificationData, recipientUid });
        console.log(`ðŸ“§ Notificação de atualização enviada para usuÃ¡rio: ${recipientUid}`);
      } catch (err) {
        console.error(`Erro ao enviar notificação de atualização para ${recipientUid}:`, err);
      }
    }));
  } catch (error) {
    console.error('Erro ao enviar notificaçÃµes de atualização:', error);
  }
}

// Função genérica para notificar mudanças de categoria
export async function sendCategoryChangeNotification(budgetId, senderUid, categoryData, changeType, prevData = null) {
  try {
    const { serverTimestamp } = await import('firebase/firestore');
    const { getById: getBudgetById } = await import('@data/repositories/budgetsRepo.js');
    const budgetData = await getBudgetById(budgetId);

    if (!budgetData) { return; }
    if (!budgetData.usuariosPermitidos || budgetData.usuariosPermitidos.length === 0) { return; }

    const senderInfo = await getUserInfo(senderUid);
    const senderName = senderInfo?.displayName || senderInfo?.email || 'UsuÃ¡rio';

    // Build changeSet when prevData exists
    const changes = {};
    if (prevData) {
      if (prevData.nome !== categoryData?.nome) {
        changes.nome = { from: prevData.nome ?? null, to: categoryData?.nome ?? null };
      }
      if (prevData.tipo !== categoryData?.tipo) {
        changes.tipo = { from: prevData.tipo ?? null, to: categoryData?.tipo ?? null };
      }
      if (prevData.limite !== categoryData?.limite) {
        changes.limite = { from: prevData.limite ?? null, to: categoryData?.limite ?? null };
      }
    }

    const notificationData = {
      budgetId,
      budgetName: budgetData.nome || 'Orçamento',
      senderUid,
      senderName,
      categoryId: categoryData?.id,
      categoryNome: categoryData?.nome,
      categoryTipo: categoryData?.tipo,
      categoryLimite: categoryData?.limite,
      changes,
      prev: prevData ? {
        nome: prevData.nome ?? null,
        tipo: prevData.tipo ?? null,
        limite: prevData.limite ?? null,
      } : null,
      createdAt: serverTimestamp(),
      read: false,
      type: changeType // 'category_added' | 'category_updated' | 'category_deleted'
    };

    const rawRecipients = [...(budgetData.usuariosPermitidos || [])];
    if (budgetData.criadoPor && !rawRecipients.includes(budgetData.criadoPor)) {
      rawRecipients.push(budgetData.criadoPor);
    }
    const recipients = rawRecipients.filter((uid, idx) => !!uid && rawRecipients.indexOf(uid) === idx && uid !== senderUid);

    const { create: createNotification } = await import('@data/repositories/notificationsRepo.js');
    await Promise.all(recipients.map(async (recipientUid) => {
      try {
        await createNotification({ ...notificationData, recipientUid });
        console.log(`ðŸ“§ Notificação de categoria (${changeType}) enviada para usuÃ¡rio: ${recipientUid}`);
      } catch (err) {
        console.error(`Erro ao enviar notificação de categoria para ${recipientUid}:`, err);
      }
    }));
  } catch (error) {
    console.error('Erro ao enviar notificaçÃµes de categoria:', error);
  }
}

// Função para sair de um orçamento compartilhado
export async function leaveSharedBudget(budgetId) {
  try {
    const { updateDoc, doc, arrayRemove } = await import('firebase/firestore');
    const { db } = await import('@data/firebase/client.js');
    const user = window.appState.currentUser;

    if (!user) {
      console.error('UsuÃ¡rio não autenticado');
      return;
    }

    const budgetRef = doc(db, 'budgets', budgetId);
    await updateDoc(budgetRef, {
      usuariosPermitidos: arrayRemove(user.uid)
    });

    console.log('âœ… UsuÃ¡rio removido do orçamento compartilhado');

    if (window.Snackbar) {
      window.Snackbar({
        message: 'âœ… Saída do orçamento realizada com sucesso',
        type: 'success'
      });
    }
  } catch (error) {
    console.error('Erro ao sair do orçamento:', error);
    if (window.Snackbar) {
      window.Snackbar({
        message: 'âŒ Erro ao sair do orçamento',
        type: 'error'
      });
    }
  }
}

// Função para remover usuÃ¡rio de um orçamento compartilhado
export async function removeUserFromBudget(budgetId, userUid) {
  try {
    const { updateDoc, doc, arrayRemove } = await import('firebase/firestore');
    const { db } = await import('@data/firebase/client.js');
    const currentUser = window.appState.currentUser;

    if (!currentUser) {
      console.error('UsuÃ¡rio não autenticado');
      return;
    }

    const budgetRef = doc(db, 'budgets', budgetId);
    await updateDoc(budgetRef, {
      usuariosPermitidos: arrayRemove(userUid)
    });

    console.log('âœ… UsuÃ¡rio removido do orçamento compartilhado');

    if (window.Snackbar) {
      window.Snackbar({
        message: 'âœ… UsuÃ¡rio removido com sucesso',
        type: 'success'
      });
    }
  } catch (error) {
    console.error('Erro ao remover usuÃ¡rio:', error);
    if (window.Snackbar) {
      window.Snackbar({
        message: 'âŒ Erro ao remover usuÃ¡rio',
        type: 'error'
      });
    }
  }
}

// Função auxiliar para buscar informaçÃµes do usuÃ¡rio
export async function getUserInfo(uid) {
  try {
    const { getDoc, doc } = await import('firebase/firestore');
    const { db } = await import('@data/firebase/client.js');
    const userDoc = await getDoc(doc(db, 'users', uid));

    if (userDoc.exists()) {
      return userDoc.data();
    } else {
      return {
        displayName: 'UsuÃ¡rio desconhecido',
        email: 'email@desconhecido.com'
      };
    }
  } catch (error) {
    console.error('Erro ao buscar informaçÃµes do usuÃ¡rio:', error);
    return {
      displayName: 'Erro ao carregar',
      email: 'erro@carregar.com'
    };
  }
}

// Envia uma notificação de teste para o DONO do orçamento
export async function sendTestNotificationToOwner(budgetId, senderUid) {
  try {
    const { serverTimestamp } = await import('firebase/firestore');
    const { getById: getBudgetById } = await import('@data/repositories/budgetsRepo.js');
    const { create: createNotification } = await import('@data/repositories/notificationsRepo.js');

    const budget = await getBudgetById(budgetId);
    if (!budget) {
      throw new Error('Orçamento não encontrado');
    }
    const ownerUid = budget.criadoPor || budget.userId;
    if (!ownerUid) {
      throw new Error('Dono do orçamento não encontrado');
    }

    const senderInfo = await getUserInfo(senderUid);
    const senderName = senderInfo?.displayName || senderInfo?.email || 'UsuÃ¡rio';

    if (ownerUid === senderUid) {
      // Evitar enviar para si próprio, manter padrão das outras funçÃµes
      try { (window.Snackbar && window.Snackbar.info) ? window.Snackbar.info('Você é o dono deste orçamento', 2500) : eventBus.emit('snackbar:show', { message: 'Você é o dono deste orçamento', type: 'info', duration: 2500 }); } catch {}
      return;
    }

    const payload = {
      type: 'test_notification',
      budgetId,
      budgetName: budget.nome || 'Orçamento',
      senderUid,
      senderName,
      message: 'Mensagem de teste enviada para o dono do orçamento',
      createdAt: serverTimestamp(),
      read: false,
      recipientUid: ownerUid,
    };

    await createNotification(payload);
    try { (window.Snackbar && window.Snackbar.success) ? window.Snackbar.success('Notificação de teste enviada ao dono', 2500) : eventBus.emit('snackbar:show', { message: 'Notificação de teste enviada ao dono', type: 'success', duration: 2500 }); } catch {}
  } catch (error) {
    console.error('Erro ao enviar notificação de teste (dono):', error);
    try { (window.Snackbar && window.Snackbar.error) ? window.Snackbar.error('Erro ao enviar teste para dono', 2500) : eventBus.emit('snackbar:show', { message: 'Erro ao enviar teste para dono', type: 'error', duration: 2500 }); } catch {}
  }
}

// Envia uma notificação de teste para TODOS os usuÃ¡rios compartilhados (exclui remetente)
export async function sendTestNotificationToShared(budgetId, senderUid) {
  try {
    const { serverTimestamp } = await import('firebase/firestore');
    const { getById: getBudgetById } = await import('@data/repositories/budgetsRepo.js');
    const { create: createNotification } = await import('@data/repositories/notificationsRepo.js');

    const budget = await getBudgetById(budgetId);
    if (!budget) {
      throw new Error('Orçamento não encontrado');
    }
    const shared = Array.isArray(budget.usuariosPermitidos) ? budget.usuariosPermitidos.slice() : [];
    // Garantir unicidade e remover vazios
    const recipients = Array.from(new Set(shared.filter(Boolean))).filter((uid) => uid !== senderUid);
    if (!recipients.length) {
      try { (window.Snackbar && window.Snackbar.info) ? window.Snackbar.info('Nenhum usuÃ¡rio compartilhado para notificar', 2500) : eventBus.emit('snackbar:show', { message: 'Nenhum usuÃ¡rio compartilhado para notificar', type: 'info', duration: 2500 }); } catch {}
      return;
    }

    const senderInfo = await getUserInfo(senderUid);
    const senderName = senderInfo?.displayName || senderInfo?.email || 'UsuÃ¡rio';

    await Promise.all(recipients.map((recipientUid) => createNotification({
      type: 'test_notification',
      budgetId,
      budgetName: budget.nome || 'Orçamento',
      senderUid,
      senderName,
      message: 'Mensagem de teste enviada para usuÃ¡rios compartilhados',
      createdAt: serverTimestamp(),
      read: false,
      recipientUid,
    })));
    try { (window.Snackbar && window.Snackbar.success) ? window.Snackbar.success('Notificação de teste enviada aos compartilhados', 2500) : eventBus.emit('snackbar:show', { message: 'Notificação de teste enviada aos compartilhados', type: 'success', duration: 2500 }); } catch {}
  } catch (error) {
    console.error('Erro ao enviar notificação de teste (compartilhados):', error);
    try { (window.Snackbar && window.Snackbar.error) ? window.Snackbar.error('Erro ao enviar teste para compartilhados', 2500) : eventBus.emit('snackbar:show', { message: 'Erro ao enviar teste para compartilhados', type: 'error', duration: 2500 }); } catch {}
  }
}
