import { Redirect, useLocalSearchParams } from "expo-router";
import { categoryState, discoveryCategory } from "@/discovery/categories";
import { ListStack } from "@/navigation/list-stack";

export default function CollectionLayout() {
  const { collection } = useLocalSearchParams<{ collection: string }>();
  const category = discoveryCategory(collection);
  if (!category) return <Redirect href="/discover" />;
  return (
    <ListStack
      scope={category.kind}
      title={category.title}
      route={`/discover/${category.id}`}
      storeKey={`discover:${category.id}`}
      initial={categoryState(category)}
      fixed={{ path: category.path, ...category.fixed }}
    />
  );
}
