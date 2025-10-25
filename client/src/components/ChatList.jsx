import React from 'react';

const ChatList = ({ 
  users, 
  currentUser, 
  selectedChat,
  unreadCounts,
  typingUsers,
  onSelectChat,
  onLogout 
}) => {
  return (
    <aside className="order-2 flex w-full flex-col rounded-3xl bg-white shadow-xl lg:order-1 lg:w-80 lg:max-h-full lg:overflow-hidden">
      <div className="border-b border-slate-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Chats</h2>
          <button
            onClick={onLogout}
            className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-gray-600 hover:border-messenger-blue hover:text-messenger-blue"
          >
            Cerrar sesión
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-4">
        {/* Chat General */}
        <div
          onClick={() => onSelectChat('general')}
          className={`mb-2 flex items-center gap-3 rounded-2xl px-4 py-3 cursor-pointer ${
            selectedChat === 'general' 
              ? 'bg-messenger-blue/10 ring-2 ring-messenger-blue' 
              : 'bg-white shadow-sm hover:bg-slate-50'
          }`}
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-messenger-blue/10 text-messenger-blue">
            #
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Chat General</span>
              {unreadCounts['general'] > 0 && (
                <span className="rounded-full bg-messenger-blue px-2 py-1 text-xs text-white">
                  {unreadCounts['general']}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Chats Privados */}
        <div className="mb-2 px-4 py-2">
          <h3 className="text-xs font-medium uppercase text-gray-500">Mensajes Directos</h3>
        </div>
        
        {users.map((user) => {
          if (user.id === currentUser.id) return null;
          const isTyping = typingUsers[user.id];
          const unreadCount = unreadCounts[user.id] || 0;

          return (
            <div
              key={user.id}
              onClick={() => onSelectChat(user.id)}
              className={`mb-2 flex items-center gap-3 rounded-2xl px-4 py-3 cursor-pointer ${
                selectedChat === user.id 
                  ? 'bg-messenger-blue/10 ring-2 ring-messenger-blue' 
                  : 'bg-white shadow-sm hover:bg-slate-50'
              }`}
            >
              <div className={`flex h-10 w-10 items-center justify-center rounded-full 
                ${user.status === 'online' 
                  ? 'bg-green-100 text-green-600' 
                  : 'bg-slate-100 text-slate-600'
                }`}
              >
                {user.name[0].toUpperCase()}
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{user.name}</span>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-messenger-blue px-2 py-1 text-xs text-white">
                      {unreadCount}
                    </span>
                  )}
                </div>
                {isTyping && (
                  <span className="text-xs text-messenger-blue">
                    Escribiendo...
                  </span>
                )}
                <span className="text-xs text-gray-500">
                  {user.status === 'online' ? 'En línea' : 'Desconectado'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
};

export default ChatList;
