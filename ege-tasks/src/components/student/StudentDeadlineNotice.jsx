import { Result } from 'antd';

/** answered/total/saved — у начатой работы: что с введёнными ответами. */
export default function StudentDeadlineNotice({ answered = 0, total = 0, saved = false }) {
  return <Result status="warning" title="Срок сдачи истёк"
    subTitle={<>
      <p>В этой работе установлен строгий срок. Начать или отправить работу больше нельзя. Обратитесь к учителю, если нужно продлить срок.</p>
      {answered > 0 && <p>Заполнено {answered} из {total}. {saved
        ? 'Ответы сохранены: если учитель продлит срок, работу можно будет закончить и отправить.'
        : 'Ответы остались на этом устройстве.'}</p>}
    </>} />;
}
