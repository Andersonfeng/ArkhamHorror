import { createApp } from 'vue'
import App from '@/App.vue'
import { router } from '@/router'
import { loadSession, loadSiteSettings } from '@/session'
import '@/style.css'

void loadSiteSettings()
void loadSession()
createApp(App).use(router).mount('#app')
