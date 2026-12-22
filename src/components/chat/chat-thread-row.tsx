import { Text } from '@/components/ui/text';
import type { AiThread } from '@/types/ai';
import { formatDistanceToNow } from 'date-fns';
import * as React from 'react';
import { Pressable, View } from 'react-native';

export const ChatThreadRow = React.memo(function ChatThreadRow({
  onLongPress,
  onOpen,
  thread,
}: {
  onLongPress: (thread: AiThread) => void;
  onOpen: (threadId: string) => void;
  thread: AiThread;
}) {
  return (
    <Pressable
      onPress={() => onOpen(thread.id)}
      onLongPress={() => onLongPress(thread)}
      delayLongPress={220}
      className="border-border active:bg-muted/40 border-b py-4">
      <View className="min-w-0 gap-1">
        <View className="flex-row items-start justify-between gap-3">
          <Text className="min-w-0 flex-1 font-semibold" numberOfLines={1}>
            {thread.title}
          </Text>
          <Text variant="small" className="text-muted-foreground shrink-0">
            {formatDistanceToNow(thread.updatedAt, { addSuffix: true })}
          </Text>
        </View>
        <Text variant="small" className="text-muted-foreground" numberOfLines={2}>
          {thread.lastMessage ?? 'No messages yet'}
        </Text>
        <Text variant="small" className="text-muted-foreground">
          {thread.messageCount} {thread.messageCount === 1 ? 'message' : 'messages'}
        </Text>
      </View>
    </Pressable>
  );
});
