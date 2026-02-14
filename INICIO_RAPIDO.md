# 🚀 Inicio Rápido - Escalamiento Horizontal

## ✅ Todo Está Listo

Ya está todo configurado. Solo necesitas ejecutar el script.

## 📋 Pasos

### 1. Ejecutar 2 Instancias

**En PowerShell:**
```powershell
.\start-2-instances.ps1
```

**En CMD:**
```bash
start-2-instances.bat
```

**Esto hará:**
1. ✅ Crear backup de tu .env actual (`.env.backup-before-horizontal`)
2. ✅ Cargar configuración optimizada (`.env.horizontal-2-instances`)
3. ✅ Abrir 2 ventanas de terminal
4. ✅ Cada ventana ejecutará una instancia

### 2. Verificar que Iniciaron Correctamente

En cada ventana deberías ver:

```
🔀 Modo Multi-Instancia:
   Instancia: 1/2  (o 2/2)
   RFCs asignados: 90/180
   Total CONCURRENCY del sistema: 40

✅ Pool de 8 workers creado para lectura de archivos
🔌 Conectando a MongoDB...
📡 Servidor de métricas Prometheus en http://localhost:3000/metrics
✅ Conectado a MongoDB
```

### 3. Monitorear (Esperar 15 minutos)

**En cada ventana verás logs cada 5 minutos:**

```
📊 ===== RESUMEN API (últimos 5.0 min) =====
🚀 Docs/min: 240

📁 ===== RESUMEN LECTURA DE ARCHIVOS =====
🚀 Velocidad: 480 archivos/min (240 docs/min)

🔍 ===== ANÁLISIS DE CUELLO DE BOTELLA =====
✅ CUELLO DE BOTELLA: API
```

**Throughput total esperado:**
```
Instance 1: 240 docs/min
Instance 2: 240 docs/min
Total: 480 docs/min ✅
```

### 4. Detener (Cuando Termine o Quieras Parar)

**Opción 1: Dejar que termine**
- Las instancias se detendrán automáticamente al terminar

**Opción 2: Detener manualmente**
- Presiona `Ctrl+C` en cada ventana
- O cierra las ventanas

## 📊 Métricas

**Prometheus:**
- Instance 1: http://localhost:3000/metrics
- Instance 2: http://localhost:3001/metrics

## ⚠️ Qué Vigilar

### Señales de que Todo Va Bien ✅

```
Latencia API: 2-5s
Timeouts: <10%
Docs/min por instancia: 200-250
```

### Señales de Problemas 🔴

```
Latencia API: >10s
Timeouts: >20%
Docs/min por instancia: <100
```

**Si ves problemas:**
1. Detén ambas instancias (Ctrl+C)
2. Reduce CONCURRENCY en `.env.horizontal-2-instances` (de 20 a 15)
3. Reinicia: `start-2-instances.bat`

## 🔄 Restaurar Configuración Original

Si quieres volver a usar una sola instancia:

```bash
# Restaurar .env original
copy .env.backup-before-horizontal .env

# Ejecutar normalmente
node index.js
```

## 📈 Próximos Pasos

**Si todo va bien con 2 instancias:**
```bash
# Probar con 3 instancias
start-3-instances.bat

# O con 6 instancias (máximo)
start-6-instances.bat
```

## 🎯 Resumen

```
✅ Backup creado: .env.backup-before-horizontal
✅ Configuración lista: .env.horizontal-2-instances
✅ Scripts listos: start-2-instances.bat

Solo ejecuta: start-2-instances.bat
```

---

**¿Listo para ejecutar?** Solo corre `start-2-instances.bat` y monitorea los logs.
