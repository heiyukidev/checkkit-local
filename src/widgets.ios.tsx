import { Text, VStack } from '@expo/ui/swift-ui'
import { containerBackground, font, foregroundStyle, widgetURL } from '@expo/ui/swift-ui/modifiers'
import { createWidget } from 'expo-widgets'

const shortcut = ({ route }: { route: 'add' | 'today' }) => {
  'widget'
  return (
    <VStack
      spacing={8}
      modifiers={[containerBackground('#1c1c1c', 'widget'), widgetURL('checkkit-local://widget/' + route)]}
    >
      <Text modifiers={[font({ size: 14, weight: 'semibold' }), foregroundStyle('#8faaff')]}>
        Checkkit
      </Text>
      <Text modifiers={[font({ size: 22, weight: 'bold' }), foregroundStyle('#ffffff')]}>
        {route === 'add' ? '＋ Add task' : 'Today'}
      </Text>
    </VStack>
  )
}

createWidget('QuickAdd', shortcut, { route: 'add' })
createWidget('TodayTasks', shortcut, { route: 'today' })
