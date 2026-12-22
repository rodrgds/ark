import { Screen } from '@/components/layout/screen';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { MarkdownText } from '@/components/ui/markdown-text';
import { RssService } from '@/services/rss/rss.service';
import { Stack, useLocalSearchParams } from 'expo-router';
import { format } from 'date-fns';
import { ExternalLink, Newspaper } from 'lucide-react-native';
import * as React from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';

type NewsItem = Awaited<ReturnType<typeof RssService.getItem>>;

export default function NewsDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = React.useState<NewsItem>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const loadRunRef = React.useRef(0);

  const load = React.useCallback(async () => {
    const runId = ++loadRunRef.current;
    if (!id) {
      setError('Missing cached article reference.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = await RssService.getItem(id);
      if (loadRunRef.current !== runId) return;
      setItem(next);
      if (next && !next.read_at) await RssService.markItemRead(next.id, true);
    } catch (loadError) {
      if (loadRunRef.current === runId) {
        setError(loadError instanceof Error ? loadError.message : 'Unable to load cached article.');
      }
    } finally {
      if (loadRunRef.current === runId) setLoading(false);
    }
  }, [id]);

  React.useEffect(() => {
    void load();
    return () => {
      loadRunRef.current += 1;
    };
  }, [load]);

  if (loading) {
    return (
      <View className="bg-background flex-1 items-center justify-center p-6">
        <ActivityIndicator />
      </View>
    );
  }

  if (!item) {
    return (
      <Screen>
        <Card className="gap-3">
          <Text variant="muted">{error ?? 'Cached article not found.'}</Text>
          {error ? (
            <Button variant="outline" onPress={() => void load()}>
              <Text>Try again</Text>
            </Button>
          ) : null}
        </Card>
      </Screen>
    );
  }

  const body = item.content || item.summary || 'This feed item did not include article text.';

  return (
    <Screen contentContainerStyle={{ paddingBottom: 40 }}>
      <Stack.Screen options={{ title: 'News' }} />
      <View className="gap-2">
        <Text variant="h1">{item.title}</Text>
        <Text variant="muted">
          {item.feed_title}
          {item.published_at ? ` · ${format(item.published_at, 'PPp')}` : ''}
        </Text>
      </View>

      <Card className="gap-3">
        <View className="flex-row items-center gap-2">
          <Icon as={Newspaper} className="text-primary size-5" />
          <Text variant="large">Offline copy</Text>
        </View>
        <MarkdownText>{body}</MarkdownText>
      </Card>

      {item.url ? (
        <Card className="gap-3">
          <Text variant="large">Source</Text>
          <Text selectable variant="muted">
            {item.url}
          </Text>
          <Button variant="outline" onPress={() => void Linking.openURL(item.url!)}>
            <Icon as={ExternalLink} className="size-4" />
            <Text>Open original</Text>
          </Button>
        </Card>
      ) : null}
    </Screen>
  );
}
