// Значение DatePicker (dayjs в МСК) → ISO со смещением +03:00 для API ЕДТ.
export const pickerIso = value => value?.format('YYYY-MM-DDTHH:mm:ss') + '+03:00';
