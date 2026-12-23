package by.kolaapp.watch

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/** Досылает сохранённые задачи, когда появляется сеть. */
class SendWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        for ((id, title) in Pending.all(applicationContext)) {
            when (Capture.send(id, title)) {
                is SendResult.Ok, is SendResult.Rejected -> Pending.remove(applicationContext, id)
                is SendResult.Retry -> return Result.retry()
                is SendResult.BadKey -> return Result.failure()   // очередь сохраняется до замены ключа
            }
        }
        return Result.success()
    }

    companion object {
        fun schedule(c: Context) {
            val req = OneTimeWorkRequestBuilder<SendWorker>()
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(c).enqueueUniqueWork("send-pending", ExistingWorkPolicy.REPLACE, req)
        }
    }
}
