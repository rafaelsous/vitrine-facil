import { View } from "react-native";

import { Skeleton, ListSkeleton } from "./Skeleton";

export function HomeSkeleton({ isDark }: Readonly<{ isDark: boolean }>) {
  return (
    <>
      <View className="mb-5 mt-5 flex-row items-center gap-4">
        <Skeleton isDark={isDark} className="h-20 w-20 rounded-3xl" />
        <Skeleton isDark={isDark} className="h-8 flex-1" />
      </View>
      <Skeleton isDark={isDark} className="mb-5 h-36 rounded-3xl" />
      <View className="mb-5 flex-row gap-3">
        <Skeleton isDark={isDark} className="h-28 flex-1 rounded-3xl" />
        <Skeleton isDark={isDark} className="h-28 flex-1 rounded-3xl" />
      </View>
      <Skeleton isDark={isDark} className="mb-3 h-7 w-40" />
      <ListSkeleton count={3} isDark={isDark} />
    </>
  );
}

export function SalesSkeleton({ isDark }: Readonly<{ isDark: boolean }>) {
  return (
    <>
      <Skeleton isDark={isDark} className="mb-2 mt-5 h-8 w-40" />
      <Skeleton isDark={isDark} className="mb-4 h-5 w-64" />
      <Skeleton isDark={isDark} className="mb-3 h-14 rounded-2xl" />
      <View className="mb-3 flex-row gap-2">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} isDark={isDark} className="h-11 w-24 rounded-xl" />
        ))}
      </View>
      <ListSkeleton count={5} isDark={isDark} />
    </>
  );
}
