export function mergeProgress(a={},b={}){
 const reviews={...a.reviews};
 for(const [id,r] of Object.entries(b.reviews||{})){
 const old=reviews[id];
 if(!old||(r.updatedAt||0)>(old.updatedAt||0)||((r.updatedAt||0)===(old.updatedAt||0)&&(r.attempts||0)>(old.attempts||0)))reviews[id]=r;
 }
 return {reviews,lessons:{...a.lessons,...b.lessons},savedWords:[...new Set([...(a.savedWords||[]),...(b.savedWords||[])])],bookmark:(b.bookmarkUpdatedAt||0)>=(a.bookmarkUpdatedAt||0)?b.bookmark??a.bookmark??null:a.bookmark??null,bookmarkUpdatedAt:Math.max(a.bookmarkUpdatedAt||0,b.bookmarkUpdatedAt||0),updatedAt:Math.max(a.updatedAt||0,b.updatedAt||0)};
}
