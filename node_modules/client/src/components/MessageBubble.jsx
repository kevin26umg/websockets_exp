import React from 'react';

const MessageBubble = React.memo(function MessageBubble({ message, isMine, senderName, initial, bgColor, textColor, formatTime }) {
  return (
    <div
      className={`message-bubble flex items-start gap-3 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}
    >
      {!isMine && (
        <div className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full ${bgColor} ${textColor} text-sm font-semibold`}>
          {initial}
        </div>
      )}
      <div
        className={`max-w-[80%] rounded-2xl px-4 py-3 shadow-sm sm:max-w-md ${
          isMine
            ? 'rounded-br-md bg-messenger-blue text-white'
            : 'rounded-bl-md bg-white text-gray-900'
        }`}
      >
        {!isMine && (
          <p className={`text-xs font-semibold uppercase tracking-wide ${textColor}`}>
            {senderName}
          </p>
        )}
        <p className="whitespace-pre-wrap text-sm sm:text-base">
          {message.content}
        </p>
        <span
          className={`mt-2 block text-right text-xs ${
            isMine ? 'text-white/80' : 'text-gray-400'
          }`}
        >
          {formatTime(message.timestamp)}
        </span>
      </div>
    </div>
  );
});

export default MessageBubble;
