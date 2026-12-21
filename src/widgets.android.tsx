import { Column, Text } from '@expo/ui/jetpack-compose'
import { background, fillMaxSize, openURL, paddingAll } from '@expo/ui/jetpack-compose/modifiers'
import { createWidget } from 'expo-widgets'

const shortcut = ({ route, scheme }: { route: 'add' | 'today'; scheme: string }) => {
  'widget'
  return (
    <Column
      modifiers={[
        fillMaxSize(),
        background('#1c1c1c'),
        openURL(scheme + '://widget/' + route),
        paddingAll(10),
      ]}
      horizontalAlignment="center"
      verticalAlignment="center"
    >
      <Text color="#8faaff" style={{ fontSize: 12, fontWeight: '600' }}>
        Checkkit
      </Text>
      <Text color="#ffffff" style={{ fontSize: 17, fontWeight: 'bold' }}>
        {route === 'add' ? '＋ Add task' : 'Today'}
      </Text>
    </Column>
  )
}

createWidget('QuickAdd', shortcut, { route: 'add', scheme: 'com.example.checkkit' })
createWidget('TodayTasks', shortcut, { route: 'today', scheme: 'com.example.checkkit' })
