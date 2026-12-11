export function canUseCompanion(session,userId,boardId,now=Date.now()){
 return !!(session?.paired&&session.user===userId&&session.board===boardId&&session.expiresAt>now&&!session.popup.closed);
}
